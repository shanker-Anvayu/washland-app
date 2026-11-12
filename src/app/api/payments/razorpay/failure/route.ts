import { NextRequest, NextResponse } from "next/server"
import { requireRole } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { applyFailure } from "@/lib/payments/service"

/**
 * POST /api/payments/razorpay/failure  { razorpay_order_id, reason }
 * Records a failed checkout attempt reported by the browser (informational only:
 * it can never mark anything paid, and the order stays payable for a retry).
 */
export async function POST(request: NextRequest) {
  const auth = await requireRole(["CUSTOMER"])
  if (auth instanceof NextResponse) return auth
  const body = await request.json().catch(() => ({}))
  const orderId = typeof body?.razorpay_order_id === "string" ? body.razorpay_order_id : ""
  const owned = orderId ? await prisma.payment.findFirst({ where: { providerOrderId: orderId, userId: auth.id }, select: { id: true } }) : null
  if (!owned) return NextResponse.json({ error: "Payment not found" }, { status: 404 })
  await applyFailure(orderId, typeof body?.reason === "string" ? body.reason : "Payment failed")
  return NextResponse.json({ success: true, status: "failed" })
}
