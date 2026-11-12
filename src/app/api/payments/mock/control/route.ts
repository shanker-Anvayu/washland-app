import { NextRequest, NextResponse } from "next/server"
import { requireRole } from "@/lib/rbac"
import { getPaymentMode, mockGatewayControl } from "@/lib/payments/gateway"

/**
 * DEV/TEST ONLY — toggles mock gateway behaviour (e.g. make refund requests fail).
 * POST /api/payments/mock/control  { refundCreateFails: boolean }
 * 404 unless mock mode; SUPER_ADMIN only.
 */
export async function POST(request: NextRequest) {
  if (getPaymentMode() !== "mock") return NextResponse.json({ error: "Not found" }, { status: 404 })
  const auth = await requireRole(["SUPER_ADMIN"])
  if (auth instanceof NextResponse) return auth
  const body = await request.json().catch(() => ({}))
  mockGatewayControl.setRefundCreateFails(body?.refundCreateFails === true)
  return NextResponse.json({ success: true, refundCreateFails: body?.refundCreateFails === true })
}
