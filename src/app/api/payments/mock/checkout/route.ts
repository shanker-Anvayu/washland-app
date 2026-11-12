import { NextRequest, NextResponse } from "next/server"
import { requireRole } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { getPaymentMode, mockGatewayControl, signCheckout } from "@/lib/payments/gateway"

/**
 * DEV/TEST ONLY — simulates the Razorpay Checkout popup.
 * POST /api/payments/mock/checkout  { razorpayOrderId, outcome: "success" | "failure" }
 * Returns exactly what Razorpay Checkout hands the browser, so the normal
 * /verify path is exercised. Returns 404 unless the gateway is in mock mode,
 * which is impossible when NODE_ENV=production.
 */
export async function POST(request: NextRequest) {
  if (getPaymentMode() !== "mock") return NextResponse.json({ error: "Not found" }, { status: 404 })
  const auth = await requireRole(["CUSTOMER"])
  if (auth instanceof NextResponse) return auth

  const body = await request.json().catch(() => ({}))
  const orderId = typeof body?.razorpayOrderId === "string" ? body.razorpayOrderId : ""
  const outcome = body?.outcome === "failure" ? "failure" : "success"
  const owned = orderId ? await prisma.payment.findFirst({ where: { providerOrderId: orderId, userId: auth.id }, select: { id: true } }) : null
  if (!owned) return NextResponse.json({ error: "Payment not found" }, { status: 404 })

  try {
    const p = mockGatewayControl.completePayment(orderId, outcome)
    if (outcome === "success") {
      return NextResponse.json({ razorpay_order_id: orderId, razorpay_payment_id: p.id, razorpay_signature: signCheckout(orderId, p.id) })
    }
    return NextResponse.json({ error: { description: p.error_description, metadata: { order_id: orderId, payment_id: p.id } } }, { status: 402 })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Mock checkout failed" }, { status: 400 })
  }
}
