import { NextRequest, NextResponse } from "next/server"
import { timingSafeEqual } from "crypto"
import { expireUnpaidOrders, isUnpaidOrderExpiryEnabled, unpaidOrderTtlMinutes } from "@/lib/order-expiry"

/**
 * GET|POST /api/cron/expire-unpaid-orders
 * Cancels online orders still unpaid after UNPAID_ORDER_TTL_MINUTES and releases
 * their coupon uses. Protected by CRON_SECRET (Vercel Cron sends it as
 * "Authorization: Bearer <CRON_SECRET>"). Coupon limits do not depend on this job:
 * stale uses are also expired lazily whenever the coupon is redeemed.
 */
function authorized(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const header = request.headers.get("authorization") || ""
  const expected = `Bearer ${secret}`
  const a = Buffer.from(header)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function handle(request: NextRequest) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 })
  }
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  if (!isUnpaidOrderExpiryEnabled()) {
    return NextResponse.json({ success: true, enabled: false, expired: 0, message: "Unpaid-order expiry is disabled (UNPAID_ORDER_EXPIRY_ENABLED != true)" })
  }
  const result = await expireUnpaidOrders()
  return NextResponse.json({ success: true, enabled: true, ttlMinutes: unpaidOrderTtlMinutes(), expired: result.expired.length, orderIds: result.expired })
}

export const GET = handle
export const POST = handle
