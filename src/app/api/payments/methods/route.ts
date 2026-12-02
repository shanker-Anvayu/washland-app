import { NextResponse } from "next/server"
import { getPaymentMode } from "@/lib/payments/gateway"

/**
 * Which payment methods can customers use right now? Pay on delivery is always available.
 * Online payment appears automatically once RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are configured.
 */
export async function GET() {
  const online = getPaymentMode() !== "disabled"
  return NextResponse.json({ online, cod: true, defaultMethod: online ? "ONLINE" : "COD" })
}
