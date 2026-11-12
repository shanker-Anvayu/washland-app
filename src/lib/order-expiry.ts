/**
 * Unpaid online-order expiry.
 *
 * An online order is "stale" when it is still PAYMENT_PENDING with paymentStatus
 * PENDING after UNPAID_ORDER_TTL_MINUTES (default 30). Expiring it cancels the
 * order and releases its coupon use in the same transaction.
 *
 * DISABLED BY DEFAULT (UNPAID_ORDER_EXPIRY_ENABLED !== "true") because, until the
 * Razorpay integration ships, online orders cannot be paid online and are confirmed
 * manually by staff — enabling expiry earlier would cancel every online order.
 *
 * Walk-in orders are created as PENDING (never PAYMENT_PENDING) and are not affected.
 */
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { releaseCouponForOrderInTx } from "@/lib/coupons"
import { logActivity } from "@/lib/activity-logger"
import { isUnpaidOrderExpiryEnabled, staleUnpaidOrderWhere, unpaidOrderTtlMinutes } from "@/lib/unpaid-orders"

export { isUnpaidOrderExpiryEnabled, staleUnpaidOrderWhere, unpaidOrderTtlMinutes } from "@/lib/unpaid-orders"

type Db = Prisma.TransactionClient

/**
 * Expire stale unpaid orders matching `where`, inside an existing transaction.
 * Each order is cancelled with a conditional update (so a concurrent payment or
 * cancellation wins cleanly) and its coupon use is released. Returns expired order ids.
 */
export async function expireUnpaidOrdersInTx(tx: Db, where: Prisma.OrderWhereInput = {}, now = new Date()): Promise<string[]> {
  if (!isUnpaidOrderExpiryEnabled()) return []
  const candidates = await tx.order.findMany({
    where: { AND: [staleUnpaidOrderWhere(now), where] },
    select: { id: true },
    take: 200,
  })
  const expired: string[] = []
  for (const { id } of candidates) {
    const res = await tx.order.updateMany({
      where: { id, ...staleUnpaidOrderWhere(now) },
      data: { status: "CANCELLED" },
    })
    if (res.count === 1) {
      await releaseCouponForOrderInTx(tx, id)
      expired.push(id)
    }
  }
  return expired
}

/** Standalone sweep (cron / lazy cleanup). Logs one activity per expired order. */
export async function expireUnpaidOrders(where: Prisma.OrderWhereInput = {}, now = new Date()) {
  if (!isUnpaidOrderExpiryEnabled()) return { enabled: false, expired: [] as string[] }
  const expired = await prisma.$transaction((tx) => expireUnpaidOrdersInTx(tx, where, now))
  if (expired.length) {
    const orders = await prisma.order.findMany({ where: { id: { in: expired } }, select: { id: true, orderNumber: true, userId: true } })
    for (const o of orders) {
      await logActivity({
        type: "ORDER_PLACED",
        description: `Order ${o.orderNumber} cancelled automatically (unpaid after ${unpaidOrderTtlMinutes()} minutes)`,
        userId: o.userId,
        metadata: { orderId: o.id, orderNumber: o.orderNumber, reason: "UNPAID_EXPIRED", newStatus: "CANCELLED" },
      })
    }
  }
  return { enabled: true, expired }
}
