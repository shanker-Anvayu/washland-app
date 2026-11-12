import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireRole } from '@/lib/rbac'
import { getScope } from '@/lib/scope'
import { normalizeIndianMobileE164 } from '@/lib/phone'
import { consumeVerificationToken, isOtpError, otpErrorBody } from '@/lib/otp'
import { phoneUsedByAnotherAccount } from '@/lib/phone-accounts'

class ProfileError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole(['CUSTOMER'])
    if (auth instanceof NextResponse) return auth
    const scope = getScope(auth)

    // Fetch customer profile
    const customer = await prisma.user.findUnique({
      where: { id: scope.userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        verifiedPhone: true,
        createdAt: true
      }
    })

    if (!customer) {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
    }

    return NextResponse.json({
      success: true,
      profile: customer
    })

  } catch (error) {
    console.error('Error fetching customer profile:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireRole(['CUSTOMER'])
    if (auth instanceof NextResponse) return auth
    const scope = getScope(auth)

    const body = await request.json()
    const { firstName, lastName, phone, phoneOtpToken } = body

    // Validate required fields
    if (!firstName || !lastName) {
      return NextResponse.json({ error: 'First name and last name are required' }, { status: 400 })
    }

    const rawPhone = typeof phone === 'string' ? phone.trim() : ''
    const newE164 = rawPhone ? normalizeIndianMobileE164(rawPhone) : null
    if (rawPhone && !newE164) {
      return NextResponse.json({ error: 'Enter a valid 10-digit Indian mobile number' }, { status: 400 })
    }

    const select = { id: true, email: true, firstName: true, lastName: true, phone: true, verifiedPhone: true, createdAt: true }
    const updatedCustomer = await prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id: scope.userId }, select: { phone: true, verifiedPhone: true } })
      if (!current) throw new ProfileError(404, 'Customer not found')
      const data: { firstName: string; lastName: string; phone?: string | null; verifiedPhone?: string | null; phoneVerifiedAt?: Date | null } = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
      }

      const currentE164 = current.verifiedPhone ?? (current.phone ? normalizeIndianMobileE164(current.phone) : null)
      if (!newE164) {
        // Removing the number
        if (current.phone || current.verifiedPhone) Object.assign(data, { phone: null, verifiedPhone: null, phoneVerifiedAt: null })
      } else if (newE164 !== currentE164 || (phoneOtpToken && newE164 !== current.verifiedPhone)) {
        // A different number, or verifying a legacy number that was never verified: must be proven
        // with an OTP to that number, bound to this user.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'phone:' + newE164}))`
        await consumeVerificationToken(tx, { token: phoneOtpToken, purpose: 'PHONE_CHANGE', phone: newE164, binding: { userId: scope.userId } })
        if (await phoneUsedByAnotherAccount(tx, newE164, scope.userId)) {
          throw new ProfileError(400, 'This mobile number is already used by another account')
        }
        Object.assign(data, { phone: newE164, verifiedPhone: newE164, phoneVerifiedAt: new Date() })
      }
      // Same number as before → unchanged (no OTP needed just to edit the name).

      return tx.user.update({ where: { id: scope.userId }, data, select })
    })

    return NextResponse.json({
      success: true,
      profile: updatedCustomer,
      message: 'Profile updated successfully'
    })

  } catch (error) {
    if (error instanceof ProfileError) return NextResponse.json({ error: error.message }, { status: error.status })
    if (isOtpError(error)) return NextResponse.json(otpErrorBody(error), { status: error.status })
    console.error('Error updating customer profile:', error instanceof Error ? error.message : 'unknown')
    
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return NextResponse.json({ error: 'Phone number already exists' }, { status: 400 })
    }
    
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
