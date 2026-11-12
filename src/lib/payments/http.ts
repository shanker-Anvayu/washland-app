import { NextResponse } from "next/server"
import { PaymentConfigError } from "@/lib/payments/gateway"
import { isPaymentError } from "@/lib/payments/service"

/** Map payment errors to JSON responses (never leaks gateway credentials). */
export function paymentErrorResponse(err: unknown, context: string) {
  if (isPaymentError(err)) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status })
  if (err instanceof PaymentConfigError) return NextResponse.json({ error: err.message, code: "PAYMENTS_UNAVAILABLE" }, { status: 503 })
  console.error(`${context} error`, err)
  return NextResponse.json({ error: "Payment request failed", code: "PAYMENT_ERROR" }, { status: 502 })
}
