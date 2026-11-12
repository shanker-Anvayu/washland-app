import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { hashPassword } from "@/lib/password"
import { checkUserDuplicates, getDuplicateErrorMessage } from "@/lib/user-validation"
import { z } from "zod"
import { logActivity } from "@/lib/activity-logger"
import { Prisma } from "@prisma/client"
import { legacyPhoneVariants, normalizeIndianMobileE164 } from "@/lib/phone"
import { consumeVerificationToken, isOtpError, otpErrorBody } from "@/lib/otp"
import { isPlaceholderEmail } from "@/lib/phone-accounts"

const signupSchema = z.object({
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
  email: z.string().email("Invalid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  phone: z.string().min(1, "Mobile number is required"),
  // One-time token from POST /api/otp/verify (purpose SIGNUP) proving ownership of `phone`.
  otpToken: z.string().min(1, "Verify your mobile number first"),
  referralCode: z.string().optional()
})

class SignupConflict extends Error {
  constructor(readonly status: number, readonly body: Record<string, unknown>) {
    super(String(body.error))
  }
}

function isMissingReferralCodeColumnError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false

  const prismaError = error as { code?: string; meta?: unknown; message?: string }
  if (prismaError.code !== "P2022") return false

  const details = `${prismaError.message || ""} ${JSON.stringify(prismaError.meta || {})}`
  return details.includes("users.referralCode")
}

let referralCodeColumnAvailabilityCache: boolean | null = null

async function hasReferralCodeColumn(): Promise<boolean> {
  if (referralCodeColumnAvailabilityCache !== null) {
    return referralCodeColumnAvailabilityCache
  }

  try {
    const rows = await prisma.$queryRaw<Array<{ exists: boolean }>>`
      SELECT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'users'
          AND column_name = 'referralCode'
      ) AS "exists"
    `

    referralCodeColumnAvailabilityCache = rows[0]?.exists === true
    return referralCodeColumnAvailabilityCache
  } catch {
    // If metadata check fails for any reason, fall back to safe mode.
    referralCodeColumnAvailabilityCache = false
    return false
  }
}

// Helper to generate a unique referral code
async function generateReferralCode(firstName: string): Promise<string> {
  const prefix = firstName.substring(0, 3).toUpperCase()
  const random = Math.floor(1000 + Math.random() * 9000)
  const code = `${prefix}${random}`

  // Check uniqueness
  const exists = await prisma.user.findUnique({
    where: { referralCode: code },
    select: { id: true }
  })
  if (exists) {
    return generateReferralCode(firstName) // Retry
  }
  return code
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const validatedData = signupSchema.parse(body)

    const phoneE164 = normalizeIndianMobileE164(validatedData.phone)
    if (!phoneE164) {
      return NextResponse.json({ error: "Enter a valid 10-digit Indian mobile number", field: "phone" }, { status: 400 })
    }

    // Email duplicates (phone duplicates are resolved below, after OTP proof, so they can't be enumerated)
    const duplicateCheck = await checkUserDuplicates(validatedData.email)
    if (duplicateCheck.isDuplicate) {
      const errorMessage = getDuplicateErrorMessage(duplicateCheck)
      return NextResponse.json(
        {
          error: errorMessage,
          field: duplicateCheck.field,
          type: 'duplicate'
        },
        { status: 400 }
      )
    }

    // Process Referral if provided (gracefully skip if DB schema is behind and referralCode column is missing)
    let referralCodeColumnAvailable = await hasReferralCodeColumn()
    let referrerId = null
    if (validatedData.referralCode && referralCodeColumnAvailable) {
      try {
        const referrer = await prisma.user.findUnique({
          where: { referralCode: validatedData.referralCode },
          select: { id: true }
        })
        if (referrer) {
          referrerId = referrer.id
        }
      } catch (error) {
        if (isMissingReferralCodeColumnError(error)) {
          referralCodeColumnAvailable = false
          referralCodeColumnAvailabilityCache = false
          referrerId = null
        } else {
          throw error
        }
      }
      // Note: If invalid code, we just ignore it for now (or could return error)
    }

    // Generate new code for this user when the referralCode column exists.
    let newReferralCode: string | null = null
    if (referralCodeColumnAvailable) {
      try {
        newReferralCode = await generateReferralCode(validatedData.firstName)
      } catch (error) {
        if (isMissingReferralCodeColumnError(error)) {
          referralCodeColumnAvailable = false
          referralCodeColumnAvailabilityCache = false
          newReferralCode = null
          referrerId = null
        } else {
          throw error
        }
      }
    }

    // Hash password
    const hashedPassword = await hashPassword(validatedData.password)
    let claimedPlaceholder = false

    // Create user (default role is CUSTOMER)
    // Using transaction to create User AND Referral link if applicable
    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"phone:" + phoneE164}))`
      // Throws (and rolls back) unless a valid, unconsumed SIGNUP token for this phone is presented.
      await consumeVerificationToken(tx, { token: validatedData.otpToken, purpose: "SIGNUP", phone: phoneE164 })

      // Accounts already using this number (verified, or legacy in any stored format)
      const holders = await tx.user.findMany({
        where: { OR: [{ verifiedPhone: phoneE164 }, { phone: { in: legacyPhoneVariants(phoneE164) } }] },
        select: { id: true, email: true, role: true },
      })
      const realAccounts = holders.filter((u) => !isPlaceholderEmail(u.email))
      const placeholders = holders.filter((u) => isPlaceholderEmail(u.email) && u.role === "CUSTOMER")
      if (realAccounts.length > 0) {
        throw new SignupConflict(400, { error: "This mobile number is already registered. Please sign in instead.", field: "phone", type: "duplicate" })
      }
      if (placeholders.length > 1) {
        console.warn("signup: ambiguous walk-in placeholders for one phone; manual review needed", placeholders.map((u) => u.id))
        throw new SignupConflict(409, { error: "We found more than one in-store account for this number. Please contact the store so it can be reviewed.", code: "AMBIGUOUS_PHONE" })
      }

      const profile = {
        firstName: validatedData.firstName,
        lastName: validatedData.lastName,
        email: validatedData.email,
        password: hashedPassword,
        phone: phoneE164,
        verifiedPhone: phoneE164,
        phoneVerifiedAt: new Date(),
      }
      const select = referralCodeColumnAvailable ? {
          id: true, firstName: true, lastName: true, email: true, role: true, createdAt: true, referralCode: true
        } : { id: true, firstName: true, lastName: true, email: true, role: true, createdAt: true }

      if (placeholders.length === 1) {
        // Claim the walk-in account: same id, so orders, coupon redemptions and limits are preserved.
        claimedPlaceholder = true
        const claimed = await tx.user.update({
          where: { id: placeholders[0].id },
          data: { ...profile, ...(referralCodeColumnAvailable && newReferralCode ? { referralCode: newReferralCode } : {}) },
          select,
        })
        return claimed as { id: string; firstName: string; lastName: string; email: string; role: string; createdAt: Date; referralCode?: string | null }
      }

      const userCreateData: Prisma.UserCreateInput = {
        ...profile,
        role: "CUSTOMER",
        ...(referralCodeColumnAvailable && newReferralCode ? { referralCode: newReferralCode } : {})
      }

      const user = await tx.user.create({
        data: userCreateData,
        select: referralCodeColumnAvailable ? {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          role: true,
          createdAt: true,
          referralCode: true
        } : {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          role: true,
          createdAt: true
        }
      })

      // If referrer exists, create the link
      if (referrerId && referralCodeColumnAvailable) {
        // Double check no partial uniqueness constraint fail on Referral table
        try {
          await tx.referral.create({
            data: {
              code: validatedData.referralCode!, // The code used
              referrerId: referrerId,
              referredId: user.id,
              status: 'PENDING'
            }
          })
        } catch (e) {
          console.error("Failed to create referral record", e)
          // Swallow error so user creation still succeeds? Or fail?
          // Better to log and continue so signup isn't blocked by referral glitch
        }
      }

      return user as {
        id: string
        firstName: string
        lastName: string
        email: string
        role: string
        createdAt: Date
        referralCode?: string | null
      }
    })

    // Log the user registration activity
    await logActivity({
      type: 'USER_REGISTERED',
      description: `New customer "${validatedData.firstName} ${validatedData.lastName}" registered`,
      userId: result.id,
      metadata: {
        userId: result.id,
        email: validatedData.email,
        role: result.role,
        referralUsed: !!referrerId,
        claimedWalkInAccount: claimedPlaceholder
      }
    })

    return NextResponse.json(
      {
        message: "User created successfully",
        user: result,
        warning: referralCodeColumnAvailable ? null : "Referral code features are temporarily disabled until DB migrations are applied."
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.issues },
        { status: 400 }
      )
    }
    if (error instanceof SignupConflict) return NextResponse.json(error.body, { status: error.status })
    if (isOtpError(error)) return NextResponse.json(otpErrorBody(error), { status: error.status })
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "This email or mobile number is already registered.", type: "duplicate" }, { status: 400 })
    }

    console.error("Signup error:", error instanceof Error ? error.message : "unknown")
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}
