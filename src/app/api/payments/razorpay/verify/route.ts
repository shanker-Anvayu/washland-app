import { NextRequest, NextResponse } from "next/server"
import { requireRole } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { getGateway, verifyCheckoutSignature } from "@/lib/payments/gateway"
import { applyAuthorized, applyCapture, applyFailure } from "@/lib/payments/service"
import { paymentErrorResponse } from "@/lib/payments/http"

/**
 * POST /api/payments/razorpay/verify  { razorpay_order_id, razorpay_payment_id, razorpay_signature }
 * Called by the browser after Razorpay Checkout succeeds. The signature proves the
 * callback came from Razorpay; the payment is then re-fetched from the gateway and its
 * order id + amount are checked against our record before anything is marked paid.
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
  const orderId = typeof body?.razorpay_order_id === "string" ? body.razorpay_order_id : ""
  const paymentId = typeof body?.razorpay_payment_id === "string" ? body.razorpay_payment_id : ""
  const signature = typeof body?.razorpay_signature === "string" ? body.razorpay_signature : ""

  try {
    if (!verifyCheckoutSignature(orderId, paymentId, signature)) {
      return NextResponse.json({ error: "Invalid payment signature", code: "INVALID_SIGNATURE" }, { status: 400 })
    }
    const payment = await prisma.payment.findFirst({ where: { providerOrderId: orderId, userId: auth.id } })
    if (!payment) return NextResponse.json({ error: "Payment not found", code: "NOT_FOUND" }, { status: 404 })

    const gw = await getGateway().fetchPayment(paymentId)
    if (gw.order_id !== orderId || gw.amount !== payment.amount) {
      return NextResponse.json({ error: "Payment does not match this order", code: "MISMATCH" }, { status: 400 })
    }

    if (gw.status === "captured") {
      const res = await applyCapture({ providerOrderId: orderId, providerPaymentId: paymentId, amount: gw.amount, source: "verify" })
      if (res.result === "amount_mismatch" || res.result === "unknown_order") {
        return NextResponse.json({ error: "Payment does not match this order", code: "MISMATCH" }, { status: 400 })
      }
      const refunded = res.result === "captured" && Boolean(res.refundReason)
      return NextResponse.json({
        success: true,
        status: refunded ? "refunding" : "paid",
        duplicate: res.result === "already_captured",
        refundReason: res.result === "captured" ? res.refundReason ?? null : null,
        purpose: payment.purpose,
        orderId: payment.orderId,
        subscriptionId: payment.subscriptionId,
        walletTransactionId: payment.walletTransactionId,
      })
    }
    if (gw.status === "authorized") {
      await applyAuthorized(orderId, paymentId)
      return NextResponse.json({ success: true, status: "pending", message: "Payment authorised; confirmation will follow shortly." }, { status: 202 })
    }
    await applyFailure(orderId, gw.error_description || `Payment ${gw.status}`, paymentId)
    return NextResponse.json({ error: gw.error_description || "Payment was not successful", code: "PAYMENT_FAILED" }, { status: 402 })
  } catch (err) {
    return paymentErrorResponse(err, "payment verify")
  }
}
