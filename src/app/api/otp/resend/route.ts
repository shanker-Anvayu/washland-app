import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { clientIp, isOtpError, otpErrorBody, resendChallenge } from "@/lib/otp"

/** POST /api/otp/resend  { challengeId, storeId? } — cooldown, resend cap and rate limits apply. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}))
  const session = await getServerSession(authOptions)
  const binding = {
    userId: session?.user?.id ?? null,
    employeeId: session?.user?.role === "STORE_ADMIN" || session?.user?.role === "SUPER_ADMIN" ? session.user.id : null,
    storeId: typeof body?.storeId === "string" ? body.storeId : null,
  }
  try {
    const result = await resendChallenge({ challengeId: body?.challengeId, ip: clientIp(request.headers), binding })
    return NextResponse.json({ sent: true, ...result })
  } catch (err) {
    if (isOtpError(err)) return NextResponse.json(otpErrorBody(err), { status: err.status })
    console.error("otp resend error", err instanceof Error ? err.message : "unknown")
    return NextResponse.json({ error: "Could not resend verification code" }, { status: 500 })
  }
}
