import { NextRequest, NextResponse } from "next/server"
import { requireRole } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { computeOrderItems, computeOrderTotals, normalizeCurrencyCode } from "@/lib/order-totals"
import { couponSummary, isCouponError, previewCoupon } from "@/lib/coupons"

/**
 * POST /api/customer/coupons/validate  { code }
 * Read-only preview for the signed-in customer's ACTIVE cart. Nothing is reserved;
 * the coupon is re-validated (with locking) at checkout. Any amounts sent are ignored.
 */
export async function POST(request: NextRequest) {
  const auth = await requireRole(["CUSTOMER"])
  if (auth instanceof NextResponse) return auth

  let body: any
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  const cart = await prisma.cart.findFirst({
    where: { userId: auth.id, status: "ACTIVE" },
    include: { items: true },
    orderBy: { createdAt: "desc" },
  })
  if (!cart || cart.items.length === 0) {
    return NextResponse.json({ error: "Your cart is empty" }, { status: 400 })
  }

  // Same subtotal computation as /api/customer/checkout.
  const computedItems = computeOrderItems(cart.items.map((i) => ({ quantity: i.quantity, unitPrice: i.unitPrice })))
  const totals = computeOrderTotals(computedItems, { currency: normalizeCurrencyCode(cart.currency) })

  try {
    const evaluation = await previewCoupon(prisma, {
      code: body?.code,
      subtotal: totals.subtotal,
      channel: "ONLINE",
      userId: auth.id,
    })
    const finalTotals = computeOrderTotals(computedItems, { currency: totals.currency, discount: evaluation.discount })
    return NextResponse.json({
      valid: true,
      coupon: couponSummary(evaluation),
      subtotal: Number(finalTotals.subtotal),
      discount: Number(finalTotals.discount),
      total: Number(finalTotals.total),
      currency: finalTotals.currency,
    })
  } catch (err) {
    if (isCouponError(err)) {
      return NextResponse.json({ valid: false, error: err.message, couponError: err.code }, { status: 400 })
    }
    console.error("coupon validate error", err)
    return NextResponse.json({ error: "Failed to validate coupon" }, { status: 500 })
  }
}
