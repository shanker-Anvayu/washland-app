import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { normalizeIndianMobileE164 } from "@/lib/phone"
import { clientIp, isOtpError, otpErrorBody, startChallenge } from "@/lib/otp"
import { assertStoreInScope, getScope, isStoreScopeError } from "@/lib/scope"
import { findVerifiedCustomer, isOtpLoginable } from "@/lib/phone-accounts"

const PURPOSES = ["SIGNUP", "LOGIN", "PHONE_CHANGE", "WALK_IN"] as const
type Purpose = (typeof PURPOSES)[number]

/**
 * POST /api/otp/send  { phone, purpose, storeId? }
 *  SIGNUP, LOGIN  → public.   LOGIN responses are identical whether or not an account exists
 *                   (no SMS is sent for unknown numbers, and that challenge can never verify).
 *  PHONE_CHANGE   → signed-in CUSTOMER (challenge bound to that user).
 *  WALK_IN        → signed-in STORE_ADMIN / SUPER_ADMIN for a store in scope (bound to employee + store).
 *                   If the number already belongs to a verified customer, no OTP is sent.
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}))
  const purpose = body?.purpose as Purpose
  if (!PURPOSES.includes(purpose)) return NextResponse.json({ error: "Invalid purpose" }, { status: 400 })
  const phone = normalizeIndianMobileE164(body?.phone)
  if (!phone) return NextResponse.json({ error: "Enter a valid 10-digit Indian mobile number", code: "INVALID_PHONE" }, { status: 400 })
  const ip = clientIp(request.headers)

  try {
    if (purpose === "PHONE_CHANGE") {
      const session = await getServerSession(authOptions)
      if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      if (session.user.role !== "CUSTOMER") return NextResponse.json({ error: "Forbidden" }, { status: 403 })
      const result = await startChallenge({ phone, purpose, ip, binding: { userId: session.user.id } })
      return NextResponse.json({ sent: true, ...result })
    }

    if (purpose === "WALK_IN") {
      const session = await getServerSession(authOptions)
      if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      if (session.user.role !== "STORE_ADMIN" && session.user.role !== "SUPER_ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 })
      const storeId = typeof body?.storeId === "string" ? body.storeId : ""
      try {
        await assertStoreInScope(storeId, getScope(session.user))
      } catch (e) {
        if (isStoreScopeError(e)) return NextResponse.json({ error: e.message }, { status: 403 })
        throw e
      }
      const verified = await findVerifiedCustomer(prisma, phone)
      if (verified) return NextResponse.json({ sent: false, alreadyVerified: true, customerName: `${verified.firstName} ${verified.lastName}`.trim() })
      const result = await startChallenge({ phone, purpose, ip, binding: { employeeId: session.user.id, storeId } })
      return NextResponse.json({ sent: true, ...result })
    }

    if (purpose === "LOGIN") {
      // Only send when OTP login can succeed: a verified customer, or exactly one walk-in placeholder.
      const loginable = await isOtpLoginable(prisma, phone)
      const result = await startChallenge({ phone, purpose, ip, suppressed: !loginable })
      return NextResponse.json({ sent: true, ...result })
    }

    const result = await startChallenge({ phone, purpose, ip })
    return NextResponse.json({ sent: true, ...result })
  } catch (err) {
    if (isOtpError(err)) return NextResponse.json(otpErrorBody(err), { status: err.status })
    console.error("otp send error", err instanceof Error ? err.message : "unknown")
    return NextResponse.json({ error: "Could not send verification code" }, { status: 500 })
  }
}
