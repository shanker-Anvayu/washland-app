import { NextRequest, NextResponse } from "next/server"
import crypto from "crypto"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getPaymentMode, verifyWebhookSignature } from "@/lib/payments/gateway"
import { applyAuthorized, applyCapture, applyFailure, applyRefundFailed, applyRefundProcessed } from "@/lib/payments/service"

/**
 * POST /api/payments/razorpay/webhook
 * Public endpoint (not behind session middleware). Authenticity = HMAC signature of the
 * RAW body with RAZORPAY_WEBHOOK_SECRET. Idempotent per x-razorpay-event-id: processed
 * events are acknowledged without re-processing; failed ones are retried by Razorpay.
 */
export async function POST(request: NextRequest) {
  if (getPaymentMode() === "disabled") {
    return NextResponse.json({ error: "Payments not configured" }, { status: 503 })
  }
  const raw = await request.text()
  if (!verifyWebhookSignature(raw, request.headers.get("x-razorpay-signature"))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 })
  }

  let body: any
  try {
    body = JSON.parse(raw)
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }
  const event = String(body?.event || "")
  // Razorpay sends x-razorpay-event-id; fall back to a hash of the body so retries still dedupe.
  const eventId = request.headers.get("x-razorpay-event-id") || `sha256:${crypto.createHash("sha256").update(raw).digest("hex")}`

  // Claim the event (unique eventId). A FAILED earlier attempt may be re-processed.
  let record
  try {
    record = await prisma.paymentWebhookEvent.create({ data: { eventId, event, payload: body } })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const existing = await prisma.paymentWebhookEvent.findUnique({ where: { eventId } })
      if (existing && existing.status !== "FAILED") {
        return NextResponse.json({ success: true, duplicate: true })
      }
      const reclaimed = await prisma.paymentWebhookEvent.updateMany({ where: { eventId, status: "FAILED" }, data: { status: "RECEIVED", error: null } })
      if (reclaimed.count !== 1) return NextResponse.json({ success: true, duplicate: true })
      record = await prisma.paymentWebhookEvent.findUnique({ where: { eventId } })
    } else {
      throw err
    }
  }

  try {
    const payment = body?.payload?.payment?.entity
    const refund = body?.payload?.refund?.entity
    let outcome = "ignored"

    switch (event) {
      case "payment.captured":
      case "order.paid": {
        if (payment?.order_id && payment?.id) {
          const r = await applyCapture({ providerOrderId: payment.order_id, providerPaymentId: payment.id, amount: Number(payment.amount), source: "webhook" })
          outcome = r.result
        }
        break
      }
      case "payment.authorized":
        if (payment?.order_id && payment?.id) {
          await applyAuthorized(payment.order_id, payment.id)
          outcome = "authorized"
        }
        break
      case "payment.failed":
        if (payment?.order_id) {
          await applyFailure(payment.order_id, payment.error_description, payment.id)
          outcome = "failed"
        }
        break
      case "refund.processed":
        if (refund?.id) outcome = await applyRefundProcessed({ providerRefundId: refund.id, providerPaymentId: refund.payment_id })
        break
      case "refund.failed":
        if (refund?.id) outcome = await applyRefundFailed({ providerRefundId: refund.id, reason: refund?.error_description })
        break
    }

    await prisma.paymentWebhookEvent.update({
      where: { id: record!.id },
      data: { status: outcome === "ignored" ? "IGNORED" : "PROCESSED", processedAt: new Date(), error: outcome === "amount_mismatch" ? "Amount mismatch: not captured" : null },
    })
    return NextResponse.json({ success: true, outcome })
  } catch (err) {
    console.error("razorpay webhook processing error", err)
    await prisma.paymentWebhookEvent.update({
      where: { id: record!.id },
      data: { status: "FAILED", error: (err instanceof Error ? err.message : "processing failed").slice(0, 500) },
    })
    return NextResponse.json({ error: "Processing failed" }, { status: 500 }) // Razorpay will retry
  }
}
