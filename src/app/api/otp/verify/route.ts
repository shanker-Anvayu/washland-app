import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { isOtpError, otpErrorBody, verifyChallenge } from "@/lib/otp"

/**
 * POST /api/otp/verify  { challengeId, code, storeId? }
 * Server-side verification. On success returns a one-time token, bound to the purpose and phone
 * (and to the signed-in customer / employee + store for PHONE_CHANGE / WALK_IN). The token is what
 * signup, OTP login, phone change and walk-in orders require; it can be used only once.
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}))
  const session = await getServerSession(authOptions)
  const binding = {
    userId: session?.user?.id ?? null,
    employeeId: session?.user?.role === "STORE_ADMIN" || session?.user?.role === "SUPER_ADMIN" ? session.user.id : null,
    storeId: typeof body?.storeId === "string" ? body.storeId : null,
  }
  try {
    const result = await verifyChallenge({ challengeId: body?.challengeId, code: body?.code, binding })
    return NextResponse.json(result)
  } catch (err) {
    if (isOtpError(err)) return NextResponse.json(otpErrorBody(err), { status: err.status })
    console.error("otp verify error", err instanceof Error ? err.message : "unknown")
    return NextResponse.json({ error: "Verification failed" }, { status: 500 })
  }
}
