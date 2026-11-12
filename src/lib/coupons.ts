/**
 * Coupon engine — the single source of truth for coupon validation and discount maths.
 *
 * Rules
 * - Discounts are ALWAYS computed here, on the server-computed order subtotal.
 *   Any discount/total sent by a browser is ignored by callers.
 * - Usage is counted from ACTIVE CouponRedemption rows (no counter column to drift).
 * - redeemCouponInTx() locks the coupon row (SELECT ... FOR UPDATE) so concurrent
 *   orders using the same coupon are serialised and limits cannot be exceeded.
 * - Limits are shared across ONLINE and WALK_IN orders (walk-in customers are
 *   resolved to the same User by phone number).
 * - releaseCouponForOrderInTx() is idempotent: only an ACTIVE redemption is released.
 */
import { Prisma, type Coupon, type CouponChannel } from "@prisma/client"
import { isUnpaidOrderExpiryEnabled, staleUnpaidOrderWhere } from "@/lib/unpaid-orders"

type Db = Prisma.TransactionClient

export const COUPON_CODE_PATTERN = /^[A-Z0-9-]{3,30}$/

export type CouponErrorCode =
  | "INVALID_CODE"
  | "NOT_FOUND"
  | "INACTIVE"
  | "NOT_STARTED"
  | "EXPIRED"
  | "CHANNEL_NOT_ALLOWED"
  | "MIN_ORDER_NOT_MET"
  | "TOTAL_LIMIT_REACHED"
  | "CUSTOMER_LIMIT_REACHED"
  | "NO_DISCOUNT"

export class CouponError extends Error {
  readonly status = 400
  constructor(readonly code: CouponErrorCode, message: string) {
    super(message)
    this.name = "CouponError"
  }
}

export function isCouponError(error: unknown): error is CouponError {
  return error instanceof CouponError
}

export function normalizeCouponCode(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toUpperCase() : ""
}

const ZERO = new Prisma.Decimal(0)
const toDecimal = (v: Prisma.Decimal | number | string) => (v instanceof Prisma.Decimal ? v : new Prisma.Decimal(v))
const money = (v: Prisma.Decimal) => v.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
const inr = (v: Prisma.Decimal | number) => `₹${toDecimal(v).toFixed(2)}`

/** Pure discount maths. Never negative, never more than the subtotal. */
export function computeCouponDiscount(
  coupon: Pick<Coupon, "discountType" | "value" | "maxDiscount">,
  subtotalInput: Prisma.Decimal | number | string
): Prisma.Decimal {
  const subtotal = toDecimal(subtotalInput)
  if (subtotal.lte(0)) return ZERO

  let discount: Prisma.Decimal
  if (coupon.discountType === "PERCENTAGE") {
    discount = subtotal.mul(toDecimal(coupon.value)).div(100)
    if (coupon.maxDiscount !== null && coupon.maxDiscount !== undefined) {
      discount = Prisma.Decimal.min(discount, toDecimal(coupon.maxDiscount))
    }
  } else {
    discount = toDecimal(coupon.value)
  }

  discount = Prisma.Decimal.max(ZERO, Prisma.Decimal.min(discount, subtotal))
  return money(discount)
}

/** Static rules that do not need usage counts. Throws CouponError. */
export function assertCouponStaticEligibility(
  coupon: Coupon,
  ctx: { subtotal: Prisma.Decimal | number | string; channel: CouponChannel; now?: Date }
) {
  const now = ctx.now ?? new Date()
  if (!coupon.isActive || coupon.deletedAt) {
    throw new CouponError("INACTIVE", "This coupon is not active.")
  }
  if (coupon.startsAt && now < coupon.startsAt) {
    throw new CouponError("NOT_STARTED", "This coupon is not valid yet.")
  }
  if (coupon.expiresAt && now > coupon.expiresAt) {
    throw new CouponError("EXPIRED", "This coupon has expired.")
  }
  if (ctx.channel === "ONLINE" && !coupon.allowOnline) {
    throw new CouponError("CHANNEL_NOT_ALLOWED", "This coupon cannot be used for online orders.")
  }
  if (ctx.channel === "WALK_IN" && !coupon.allowWalkIn) {
    throw new CouponError("CHANNEL_NOT_ALLOWED", "This coupon cannot be used for walk-in orders.")
  }
  if (coupon.minOrderValue !== null && toDecimal(ctx.subtotal).lt(toDecimal(coupon.minOrderValue))) {
    throw new CouponError("MIN_ORDER_NOT_MET", `Minimum order value for this coupon is ${inr(coupon.minOrderValue)}.`)
  }
}

/**
 * ACTIVE redemptions that still count against limits. When unpaid-order expiry is
 * enabled, uses held by orders that are past the payment window do not count.
 */
function countedRedemptionsWhere(couponId: string, now: Date, userId?: string): Prisma.CouponRedemptionWhereInput {
  return {
    couponId,
    status: "ACTIVE",
    ...(userId ? { userId } : {}),
    ...(isUnpaidOrderExpiryEnabled() ? { NOT: { order: staleUnpaidOrderWhere(now) } } : {}),
  }
}

/**
 * Inside the coupon lock: cancel stale unpaid orders holding this coupon and release
 * their uses, so limits are correct even if no background sweep has run yet.
 * Conditional updates make this safe against a concurrent payment/cancellation.
 */
async function expireStaleHoldersInTx(tx: Db, couponId: string, now: Date) {
  if (!isUnpaidOrderExpiryEnabled()) return
  const stale = await tx.couponRedemption.findMany({
    where: { couponId, status: "ACTIVE", order: staleUnpaidOrderWhere(now) },
    select: { orderId: true },
  })
  for (const { orderId } of stale) {
    const res = await tx.order.updateMany({ where: { id: orderId, ...staleUnpaidOrderWhere(now) }, data: { status: "CANCELLED" } })
    if (res.count === 1) await releaseCouponForOrderInTx(tx, orderId)
  }
}

async function assertUsageLimits(db: Db, coupon: Coupon, userId: string | null, now: Date) {
  if (coupon.totalLimit !== null) {
    const used = await db.couponRedemption.count({ where: countedRedemptionsWhere(coupon.id, now) })
    if (used >= coupon.totalLimit) {
      throw new CouponError("TOTAL_LIMIT_REACHED", "This coupon has reached its usage limit.")
    }
  }
  if (coupon.perCustomerLimit !== null && userId) {
    const usedByCustomer = await db.couponRedemption.count({
      where: countedRedemptionsWhere(coupon.id, now, userId),
    })
    if (usedByCustomer >= coupon.perCustomerLimit) {
      throw new CouponError("CUSTOMER_LIMIT_REACHED", "This customer has already used this coupon the maximum number of times.")
    }
  }
}

export interface CouponEvaluation {
  coupon: Coupon
  discount: Prisma.Decimal
}

async function evaluate(
  db: Db,
  input: { code: unknown; subtotal: Prisma.Decimal | number | string; channel: CouponChannel; userId: string | null; now?: Date },
  lock: boolean
): Promise<CouponEvaluation> {
  const code = normalizeCouponCode(input.code)
  if (!COUPON_CODE_PATTERN.test(code)) {
    throw new CouponError("INVALID_CODE", "Enter a valid coupon code.")
  }

  if (lock) {
    // Serialise every redemption of this coupon until the surrounding transaction ends.
    await db.$queryRaw`SELECT id FROM coupons WHERE code = ${code} FOR UPDATE`
  }

  const coupon = await db.coupon.findUnique({ where: { code } })
  if (!coupon || coupon.deletedAt) {
    throw new CouponError("NOT_FOUND", "Coupon code not found.")
  }

  assertCouponStaticEligibility(coupon, input)
  const now = input.now ?? new Date()
  if (lock) await expireStaleHoldersInTx(db, coupon.id, now)
  await assertUsageLimits(db, coupon, input.userId, now)

  const discount = computeCouponDiscount(coupon, input.subtotal)
  if (discount.lte(0)) {
    throw new CouponError("NO_DISCOUNT", "This coupon gives no discount on this order.")
  }
  return { coupon, discount }
}

/** Read-only preview (no lock, nothing reserved). Use for "Apply" buttons. */
export function previewCoupon(
  db: Db,
  input: { code: unknown; subtotal: Prisma.Decimal | number | string; channel: CouponChannel; userId: string | null; now?: Date }
) {
  return evaluate(db, input, false)
}

/**
 * Validate + lock inside an order-creation transaction. After creating the order,
 * call recordCouponRedemptionInTx() in the SAME transaction.
 */
export function redeemCouponInTx(
  tx: Db,
  input: { code: unknown; subtotal: Prisma.Decimal | number | string; channel: CouponChannel; userId: string; now?: Date }
) {
  return evaluate(tx, input, true)
}

export function recordCouponRedemptionInTx(
  tx: Db,
  data: { coupon: Coupon; userId: string; orderId: string; discount: Prisma.Decimal; channel: CouponChannel }
) {
  return tx.couponRedemption.create({
    data: {
      couponId: data.coupon.id,
      userId: data.userId,
      orderId: data.orderId,
      codeSnapshot: data.coupon.code,
      discountAmount: data.discount,
      channel: data.channel,
    },
  })
}

/**
 * Release the coupon use attached to an order (e.g. on cancellation).
 * Idempotent: only an ACTIVE redemption is flipped, so repeated calls release at most once.
 * Returns the number of redemptions released (0 or 1).
 */
export async function releaseCouponForOrderInTx(tx: Db, orderId: string): Promise<number> {
  const result = await tx.couponRedemption.updateMany({
    where: { orderId, status: "ACTIVE" },
    data: { status: "RELEASED", releasedAt: new Date() },
  })
  return result.count
}

/** Convenience for responses. */
export function couponSummary(evaluation: CouponEvaluation) {
  const c = evaluation.coupon
  return {
    code: c.code,
    description: c.description,
    discountType: c.discountType,
    value: Number(c.value),
    maxDiscount: c.maxDiscount === null ? null : Number(c.maxDiscount),
    discount: Number(evaluation.discount),
  }
}
