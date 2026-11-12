import { NextResponse } from 'next/server'
import { prisma } from '../../../../../src/lib/prisma'
import requireAdminHybrid from '../../../../../src/lib/hybrid-auth'
import { checkUserDuplicates, getDuplicateErrorMessage } from '../../../../../src/lib/user-validation'
import { UserRole } from '@prisma/client'
import { checkAdminPhoneEdit, PhoneConflictError } from '../../../../../src/lib/phone-accounts'

const userResponseSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  managedStores: {
    select: {
      id: true,
      name: true,
      address: true,
      city: true,
      state: true,
      zipCode: true,
      phone: true,
      isActive: true,
      createdAt: true,
      updatedAt: true
    }
  },
  _count: {
    select: {
      orders: true
    }
  }
} as const

export async function GET(req: Request) {
  try {
    const auth = await requireAdminHybrid(req, ['SUPER_ADMIN'])
    // Return any auth failure: 401 (not signed in) or 403 (role not allowed).
    if (auth instanceof NextResponse) return auth

    const { searchParams } = new URL(req.url)
    const role = searchParams.get('role')

    const whereClause = {
      ...(role && role !== 'all' && { role: role as UserRole })
    }

    const users = await prisma.user.findMany({
      where: whereClause,
      select: userResponseSelect,
      orderBy: { createdAt: 'desc' }
    })
    
    return NextResponse.json(users)
  } catch (err) {
    console.error('users GET error', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : 'failed' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAdminHybrid(req, ['SUPER_ADMIN'])
    // Return any auth failure: 401 (not signed in) or 403 (role not allowed).
    if (auth instanceof NextResponse) return auth

    const body = await req.json()
    const { 
      firstName,
      lastName,
      email,
      phone,
      role,
      storeId
    } = body

    if (!firstName || !lastName || !email || !role) {
      return NextResponse.json({ error: 'First name, last name, email, and role are required' }, { status: 400 })
    }

    // Check for duplicate email and phone
    const duplicateCheck = await checkUserDuplicates(email, phone)
    if (duplicateCheck.isDuplicate) {
      const errorMessage = getDuplicateErrorMessage(duplicateCheck)
      return NextResponse.json({ 
        error: errorMessage,
        field: duplicateCheck.field,
        type: 'duplicate'
      }, { status: 400 })
    }

    const phoneValue = await checkAdminPhoneEdit(prisma, { userId: null, phone: phone ?? '' })

    // Create user
    const userData = {
      firstName,
      lastName,
      email,
      phone: phoneValue || '',
      role: role as UserRole,
      password: '', // User should set password via onboarding
      isActive: true
    }

    const user = await prisma.user.create({
      data: userData,
      select: userResponseSelect
    })

    // Update store manager if specified
    if (role === 'STORE_ADMIN' && storeId) {
      await prisma.store.update({
        where: { id: storeId },
        data: { adminId: user.id }
      })
    }

    return NextResponse.json(user)
  } catch (err) {
    if (err instanceof PhoneConflictError) return NextResponse.json({ error: err.message, code: err.code, field: 'phone' }, { status: err.status })
    console.error('users POST error', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : 'failed' }, { status: 500 })
  }
}
