/**
 * Configuration + filters for unpaid online-order expiry (no imports of other
 * domain modules, so both coupons.ts and order-expiry.ts can use it).
 *
 * DISABLED BY DEFAULT: set UNPAID_ORDER_EXPIRY_ENABLED="true" only once online
 * payment (Razorpay) is live. Until then online orders are confirmed manually and
 * would otherwise all be cancelled after the TTL.
 */
import type { Prisma } from "@prisma/client"

export function isUnpaidOrderExpiryEnabled() {
  return process.env.UNPAID_ORDER_EXPIRY_ENABLED === "true"
}

export function unpaidOrderTtlMinutes() {
  const n = Number(process.env.UNPAID_ORDER_TTL_MINUTES)
  return Number.isFinite(n) && n > 0 ? n : 30
}

export function unpaidOrderCutoff(now = new Date()) {
  return new Date(now.getTime() - unpaidOrderTtlMinutes() * 60_000)
}

/** Orders still waiting for online payment after the TTL. Walk-in orders are PENDING, never PAYMENT_PENDING. */
export function staleUnpaidOrderWhere(now = new Date()): Prisma.OrderWhereInput {
  return {
    status: "PAYMENT_PENDING",
    paymentStatus: "PENDING",
    createdAt: { lt: unpaidOrderCutoff(now) },
    // Never expire an order whose payment is already in flight or received.
    payments: { none: { status: { in: ["AUTHORIZED", "CAPTURED"] } } },
  }
}
