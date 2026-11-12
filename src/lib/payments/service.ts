/**
 * Payment business rules (gateway-agnostic).
 *
 *  - Amounts ALWAYS come from the database (order total incl. coupon discount,
 *    pending wallet top-up amount, subscription plan price). Never from the client.
 *  - applyCapture() is the single idempotent "money received" path used by both the
 *    checkout callback (/verify) and webhooks. A per-payment row lock plus conditional
 *    updates guarantee each effect (order confirmation, wallet credit, subscription
 *    activation) happens exactly once.
 *  - A capture for a target that is already paid, cancelled or expired is kept as a
 *    record and fully refunded automatically.
 *  - Refunds are PENDING until the gateway confirms them (refund.processed webhook).
 */
import { BillingCycle, Prisma, type Payment, type PaymentPurpose } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { logActivity } from "@/lib/activity-logger"
import { getGateway, getPaymentMode } from "@/lib/payments/gateway"
import { isUnpaidOrderExpiryEnabled, staleUnpaidOrderWhere } from "@/lib/unpaid-orders"

type Tx = Prisma.TransactionClient

export class PaymentError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message)
    this.name = "PaymentError"
  }
}
export const isPaymentError = (e: unknown): e is PaymentError => e instanceof PaymentError

export function rupeesToPaise(value: Prisma.Decimal | number | string): number {
  return new Prisma.Decimal(value).mul(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP).toNumber()
}
const paiseToRupees = (paise: number) => new Prisma.Decimal(paise).div(100)

export function addRenewDate(startAt: Date, cycle: BillingCycle) {
  const d = new Date(startAt)
  if (cycle === "WEEKLY") d.setDate(d.getDate() + 7)
  else if (cycle === "MONTHLY") d.setMonth(d.getMonth() + 1)
  else if (cycle === "QUARTERLY") d.setMonth(d.getMonth() + 3)
  else d.setFullYear(d.getFullYear() + 1)
  return d
}

// ---------------------------------------------------------------- targets
export interface PayTarget {
  purpose: PaymentPurpose
  orderId?: string
  walletTransactionId?: string
  subscriptionId?: string
  amount: number // paise
  receipt: string
  description: string
}

/** Validate ownership + state and compute the payable amount from the DB. */
export async function resolvePayTarget(userId: string, purpose: unknown, targetId: unknown): Promise<PayTarget> {
  const id = typeof targetId === "string" ? targetId.trim() : ""
  if (!id) throw new PaymentError(400, "TARGET_REQUIRED", "A target id is required")

  if (purpose === "ORDER") {
    const order = await prisma.order.findFirst({ where: { id, userId } })
    // Same 404 for "not yours" and "does not exist": no existence leak.
    if (!order) throw new PaymentError(404, "NOT_FOUND", "Order not found")
    if (order.paymentStatus === "PAID") throw new PaymentError(409, "ALREADY_PAID", "This order is already paid")
    if (order.status !== "PAYMENT_PENDING" || order.paymentStatus !== "PENDING") {
      throw new PaymentError(409, "NOT_PAYABLE", "This order cannot be paid")
    }
    if (isUnpaidOrderExpiryEnabled()) {
      const stale = await prisma.order.count({ where: { AND: [{ id }, staleUnpaidOrderWhere()] } })
      if (stale) throw new PaymentError(409, "EXPIRED", "The payment window for this order has expired")
    }
    const amount = rupeesToPaise(order.totalAmount)
    if (amount <= 0) throw new PaymentError(409, "NOTHING_TO_PAY", "Nothing to pay for this order")
    return { purpose, orderId: id, amount, receipt: order.orderNumber, description: `Washland order ${order.orderNumber}` }
  }

  if (purpose === "WALLET_TOPUP") {
    const tx = await prisma.walletTransaction.findFirst({ where: { id, wallet: { userId } } })
    if (!tx) throw new PaymentError(404, "NOT_FOUND", "Top-up not found")
    const status = (tx.metadata as any)?.status
    if (tx.source !== "WALLET_TOPUP_PENDING" || status !== "PENDING") {
      throw new PaymentError(409, "NOT_PAYABLE", "This top-up is not awaiting payment")
    }
    const amount = rupeesToPaise(tx.amount)
    if (amount <= 0) throw new PaymentError(409, "NOTHING_TO_PAY", "Nothing to pay")
    return { purpose, walletTransactionId: id, amount, receipt: `topup_${id}`.slice(0, 40), description: "Washland wallet top-up" }
  }

  if (purpose === "SUBSCRIPTION") {
    const sub = await prisma.subscription.findFirst({ where: { id, userId }, include: { plan: true } })
    if (!sub) throw new PaymentError(404, "NOT_FOUND", "Subscription not found")
    if (sub.status !== "PAYMENT_PENDING") throw new PaymentError(409, "NOT_PAYABLE", "This subscription is not awaiting payment")
    const amount = rupeesToPaise(sub.plan.price)
    if (amount <= 0) throw new PaymentError(409, "NOTHING_TO_PAY", "This plan is free")
    return { purpose, subscriptionId: id, amount, receipt: `sub_${id}`.slice(0, 40), description: `Washland plan: ${sub.plan.name}` }
  }

  throw new PaymentError(400, "BAD_PURPOSE", "purpose must be ORDER, WALLET_TOPUP or SUBSCRIPTION")
}

const targetWhere = (t: Pick<PayTarget, "purpose" | "orderId" | "walletTransactionId" | "subscriptionId">): Prisma.PaymentWhereInput =>
  t.purpose === "ORDER" ? { orderId: t.orderId } : t.purpose === "WALLET_TOPUP" ? { walletTransactionId: t.walletTransactionId } : { subscriptionId: t.subscriptionId }

/**
 * Create (or reuse) a gateway order for the target. Reuses an open attempt with the same
 * amount, so double clicks never create parallel payable orders.
 */
export async function createPaymentAttempt(userId: string, purpose: unknown, targetId: unknown) {
  const target = await resolvePayTarget(userId, purpose, targetId)
  const gateway = getGateway()

  const open = await prisma.payment.findFirst({
    where: { ...targetWhere(target), userId, status: { in: ["CREATED", "FAILED"] }, amount: target.amount, provider: gateway.mode },
    orderBy: { createdAt: "desc" },
  })
  if (open) return { payment: open, target, keyId: gateway.keyId, mode: gateway.mode, reused: true }

  const gwOrder = await gateway.createOrder({
    amount: target.amount,
    currency: "INR",
    receipt: target.receipt,
    notes: { purpose: target.purpose, targetId: String(targetId), userId },
  })
  if (gwOrder.amount !== target.amount) throw new PaymentError(502, "GATEWAY_AMOUNT_MISMATCH", "Payment gateway returned a different amount")

  const payment = await prisma.payment.create({
    data: {
      purpose: target.purpose,
      userId,
      orderId: target.orderId,
      walletTransactionId: target.walletTransactionId,
      subscriptionId: target.subscriptionId,
      provider: gateway.mode,
      providerOrderId: gwOrder.id,
      amount: target.amount,
      currency: "INR",
    },
  })
  return { payment, target, keyId: gateway.keyId, mode: gateway.mode, reused: false }
}

// ---------------------------------------------------------------- capture
export type CaptureResult =
  | { result: "captured"; payment: Payment; refundReason?: string }
  | { result: "already_captured"; payment: Payment }
  | { result: "unknown_order" }
  | { result: "amount_mismatch"; payment: Payment }

async function lockPayment(tx: Tx, providerOrderId: string) {
  await tx.$queryRaw`SELECT id FROM payments WHERE "providerOrderId" = ${providerOrderId} FOR UPDATE`
  return tx.payment.findUnique({ where: { providerOrderId } })
}

/**
 * Idempotent: record that money was received for a gateway order. Applies the
 * purpose's effect exactly once. Captures for targets that can no longer accept
 * the money (already paid / cancelled / expired) are flagged for a full refund.
 */
export async function applyCapture(input: { providerOrderId: string; providerPaymentId: string; amount: number; source: "verify" | "webhook" }): Promise<CaptureResult> {
  const outcome = await prisma.$transaction(async (tx): Promise<CaptureResult> => {
    const pay = await lockPayment(tx, input.providerOrderId)
    if (!pay) return { result: "unknown_order" }
    if (input.amount !== pay.amount) return { result: "amount_mismatch", payment: pay }
    if (pay.status === "CAPTURED" || pay.status === "REFUND_PENDING" || pay.status === "REFUNDED") {
      return { result: "already_captured", payment: pay }
    }

    const captured = await tx.payment.update({
      where: { id: pay.id },
      data: { status: "CAPTURED", providerPaymentId: input.providerPaymentId, capturedAt: new Date(), failureReason: null },
    })

    let refundReason: string | undefined
    if (pay.purpose === "ORDER" && pay.orderId) {
      const res = await tx.order.updateMany({
        where: { id: pay.orderId, status: "PAYMENT_PENDING", paymentStatus: "PENDING" },
        data: { paymentStatus: "PAID", status: "CONFIRMED" },
      })
      if (res.count === 0) {
        const order = await tx.order.findUnique({ where: { id: pay.orderId }, select: { status: true, paymentStatus: true } })
        refundReason = order?.paymentStatus === "PAID" ? "DUPLICATE_PAYMENT" : `ORDER_${order?.status ?? "MISSING"}`
      }
    } else if (pay.purpose === "WALLET_TOPUP" && pay.walletTransactionId) {
      const wtx = await tx.walletTransaction.findUnique({ where: { id: pay.walletTransactionId } })
      const status = (wtx?.metadata as any)?.status
      if (wtx && wtx.source === "WALLET_TOPUP_PENDING" && status === "PENDING") {
        await tx.walletTransaction.update({
          where: { id: wtx.id },
          data: {
            source: "WALLET_TOPUP",
            metadata: { ...((wtx.metadata as object) || {}), status: "COMPLETED", paymentId: captured.id, providerPaymentId: input.providerPaymentId, completedAt: new Date().toISOString() },
          },
        })
        await tx.wallet.update({ where: { id: wtx.walletId }, data: { balance: { increment: paiseToRupees(pay.amount) } } })
      } else {
        refundReason = "DUPLICATE_PAYMENT"
      }
    } else if (pay.purpose === "SUBSCRIPTION" && pay.subscriptionId) {
      const sub = await tx.subscription.findUnique({ where: { id: pay.subscriptionId }, include: { plan: { select: { billingCycle: true } } } })
      const now = new Date()
      const res = await tx.subscription.updateMany({
        where: { id: pay.subscriptionId, status: "PAYMENT_PENDING" },
        data: { status: "ACTIVE", startAt: now, renewAt: sub ? addRenewDate(now, sub.plan.billingCycle) : undefined },
      })
      if (res.count === 0) refundReason = sub?.status === "ACTIVE" ? "DUPLICATE_PAYMENT" : `SUBSCRIPTION_${sub?.status ?? "MISSING"}`
    }

    if (refundReason) {
      await tx.payment.update({ where: { id: captured.id }, data: { isDuplicate: refundReason === "DUPLICATE_PAYMENT" } })
    }
    return { result: "captured", payment: captured, refundReason }
  })

  if (outcome.result === "captured") {
    await logActivity({
      type: "PAYMENT_RECEIVED",
      description: `Online payment of ₹${paiseToRupees(outcome.payment.amount).toFixed(2)} received (${outcome.payment.purpose.toLowerCase()})`,
      userId: outcome.payment.userId,
      metadata: {
        paymentId: outcome.payment.id,
        purpose: outcome.payment.purpose,
        orderId: outcome.payment.orderId,
        walletTransactionId: outcome.payment.walletTransactionId,
        subscriptionId: outcome.payment.subscriptionId,
        provider: outcome.payment.provider,
        providerPaymentId: input.providerPaymentId,
        amountPaise: outcome.payment.amount,
        source: input.source,
        ...(outcome.refundReason ? { autoRefund: outcome.refundReason } : {}),
      },
    })
    if (outcome.refundReason) await requestFullRefund(outcome.payment.id, outcome.refundReason)
  }
  return outcome
}

export async function applyAuthorized(providerOrderId: string, providerPaymentId: string) {
  await prisma.payment.updateMany({
    where: { providerOrderId, status: { in: ["CREATED", "FAILED"] } },
    data: { status: "AUTHORIZED", providerPaymentId },
  })
}

/** A failed attempt. The gateway order stays retryable, so the target is untouched. */
export async function applyFailure(providerOrderId: string, reason: string | null | undefined, providerPaymentId?: string | null) {
  const res = await prisma.payment.updateMany({
    where: { providerOrderId, status: { in: ["CREATED", "AUTHORIZED", "FAILED"] } },
    data: { status: "FAILED", failureReason: (reason || "Payment failed").slice(0, 500) },
  })
  return res.count
}

// ---------------------------------------------------------------- refunds
/**
 * Request a FULL refund for a captured payment. Idempotent (one Refund per payment).
 * The refund stays PENDING until the gateway confirms it via webhook.
 */
export async function requestFullRefund(paymentId: string, reason: string) {
  const claimed = await prisma.$transaction(async (tx) => {
    const pay = await tx.payment.findUnique({ where: { id: paymentId }, include: { refund: true } })
    if (!pay || pay.status !== "CAPTURED") return null
    if (pay.refund && pay.refund.status !== "FAILED") return null
    const moved = await tx.payment.updateMany({ where: { id: paymentId, status: "CAPTURED" }, data: { status: "REFUND_PENDING" } })
    if (moved.count !== 1) return null
    const refund = pay.refund
      ? await tx.refund.update({ where: { id: pay.refund.id }, data: { status: "PENDING", failureReason: null, reason } })
      : await tx.refund.create({ data: { paymentId, amount: pay.amount, reason, status: "PENDING" } })
    return { pay, refund }
  })
  if (!claimed) return null

  try {
    const gwRefund = await getGateway().createRefund({
      paymentId: claimed.pay.providerPaymentId as string,
      amount: claimed.pay.amount,
      notes: { reason, paymentId },
    })
    return prisma.refund.update({ where: { id: claimed.refund.id }, data: { providerRefundId: gwRefund.id } })
  } catch (err) {
    // Gateway rejected/unreachable: record failure, money is still captured.
    await prisma.$transaction([
      prisma.refund.update({ where: { id: claimed.refund.id }, data: { status: "FAILED", failureReason: (err instanceof Error ? err.message : "Refund request failed").slice(0, 500) } }),
      prisma.payment.update({ where: { id: paymentId }, data: { status: "CAPTURED" } }),
    ])
    return null
  }
}

/** Full refund of every captured payment for a cancelled order (no-op for unpaid / free orders). */
export async function refundCancelledOrder(orderId: string, reason = "ORDER_CANCELLED") {
  const pays = await prisma.payment.findMany({ where: { orderId, purpose: "ORDER", status: "CAPTURED" }, select: { id: true } })
  const results = []
  for (const p of pays) results.push(await requestFullRefund(p.id, reason))
  return results
}

/** Gateway confirmed a refund (refund.processed). Idempotent. */
export async function applyRefundProcessed(input: { providerRefundId: string; providerPaymentId: string }) {
  return prisma.$transaction(async (tx) => {
    const refund =
      (await tx.refund.findUnique({ where: { providerRefundId: input.providerRefundId }, include: { payment: true } })) ??
      (await tx.refund.findFirst({ where: { payment: { providerPaymentId: input.providerPaymentId } }, include: { payment: true } }))
    if (!refund) return "unknown"
    if (refund.status === "PROCESSED") return "already"
    await tx.refund.update({ where: { id: refund.id }, data: { status: "PROCESSED", processedAt: new Date(), providerRefundId: refund.providerRefundId ?? input.providerRefundId } })
    await tx.payment.update({ where: { id: refund.paymentId }, data: { status: "REFUNDED" } })
    if (refund.payment.purpose === "ORDER" && refund.payment.orderId && !refund.payment.isDuplicate) {
      await tx.order.updateMany({ where: { id: refund.payment.orderId, paymentStatus: "PAID" }, data: { paymentStatus: "REFUNDED" } })
    }
    return "processed"
  })
}

/** Gateway reported the refund failed (refund.failed). Money stays captured; can be retried. */
export async function applyRefundFailed(input: { providerRefundId: string; reason?: string | null }) {
  return prisma.$transaction(async (tx) => {
    const refund = await tx.refund.findUnique({ where: { providerRefundId: input.providerRefundId } })
    if (!refund) return "unknown"
    if (refund.status !== "PENDING") return "ignored"
    await tx.refund.update({ where: { id: refund.id }, data: { status: "FAILED", failureReason: (input.reason || "Refund failed at gateway").slice(0, 500) } })
    await tx.payment.updateMany({ where: { id: refund.paymentId, status: "REFUND_PENDING" }, data: { status: "CAPTURED" } })
    return "failed"
  })
}

export const paymentMode = getPaymentMode
