import { legacyPhoneVariants } from "@/lib/phone"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAdminHybrid } from "@/lib/hybrid-auth"
import { assertStoreInScope, getScope, isStoreScopeError } from "@/lib/scope"
import { computeOrderTotals } from "@/lib/order-totals"
import { parseWalkInItems, priceWalkInItems } from "@/lib/walk-in-pricing"
import { normalizeIndianMobile } from "@/lib/walk-in"
import { couponSummary, isCouponError, previewCoupon } from "@/lib/coupons"

/**
 * POST /api/admin/orders/walk-in/coupon-preview  { storeId, code, phone?, items }
 * Store admins may APPLY coupons (preview only here; nothing is reserved).
 * Prices come from the same server-side pricing as walk-in orders; client amounts are ignored.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAdminHybrid(request, ["SUPER_ADMIN", "STORE_ADMIN"])
  if (auth instanceof NextResponse) return auth
  const scope = getScope(auth)

  let body: any
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  const storeId = typeof body?.storeId === "string" ? body.storeId : ""
  if (!storeId) return NextResponse.json({ error: "storeId is required" }, { status: 400 })

  try {
    await assertStoreInScope(storeId, scope)
  } catch (scopeError) {
    if (isStoreScopeError(scopeError)) return NextResponse.json({ error: scopeError.message }, { status: 403 })
    throw scopeError
  }

  const parsed = parseWalkInItems(body?.items)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: parsed.status })
  const pricing = await priceWalkInItems(storeId, parsed.qtyByService)
  if (!pricing.ok) return NextResponse.json({ error: pricing.error }, { status: pricing.status })

  // Per-customer limits: look up (never create) the customer by phone, like the order endpoint.
  const phone = normalizeIndianMobile(typeof body?.phone === "string" ? body.phone : "")
  const customer = phone
    ? await prisma.user.findFirst({
        where: { role: "CUSTOMER", OR: [{ verifiedPhone: `+91${phone}` }, { phone: { in: legacyPhoneVariants(`+91${phone}`) } }] },
        // Prefer the verified owner of the number (verifiedPhone is NULL for legacy rows → sorts last).
        orderBy: [{ phoneVerifiedAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
        select: { id: true },
      })
    : null

  try {
    const evaluation = await previewCoupon(prisma, {
      code: body?.code,
      subtotal: pricing.totals.subtotal,
      channel: "WALK_IN",
      userId: customer?.id ?? null,
    })
    const finalTotals = computeOrderTotals(pricing.computedItems, { currency: pricing.totals.currency, discount: evaluation.discount })
    return NextResponse.json({
      valid: true,
      coupon: couponSummary(evaluation),
      subtotal: Number(finalTotals.subtotal),
      discount: Number(finalTotals.discount),
      total: Number(finalTotals.total),
      currency: finalTotals.currency,
      customerLimitChecked: Boolean(customer),
    })
  } catch (err) {
    if (isCouponError(err)) {
      return NextResponse.json({ valid: false, error: err.message, couponError: err.code }, { status: 400 })
    }
    console.error("walk-in coupon preview error", err)
    return NextResponse.json({ error: "Failed to validate coupon" }, { status: 500 })
  }
}
