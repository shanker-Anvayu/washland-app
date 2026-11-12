import { NextResponse } from 'next/server'
import { prisma } from '../../../../../../src/lib/prisma'
import requireAdminHybrid from '../../../../../../src/lib/hybrid-auth'
import { Prisma, UserRole } from '@prisma/client'
import { checkAdminPhoneEdit, PhoneConflictError } from '../../../../../../src/lib/phone-accounts'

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

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdminHybrid(req, ['SUPER_ADMIN'])
    // Return any auth failure: 401 (not signed in) or 403 (role not allowed).
    if (auth instanceof NextResponse) return auth

    const { id } = await params
    
    const user = await prisma.user.findUnique({
      where: { id },
      select: userResponseSelect
    })
    
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }
    
    return NextResponse.json(user)
  } catch (err) {
    console.error('user GET error', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : 'failed' }, { status: 500 })
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdminHybrid(req, ['SUPER_ADMIN'])
    // Return any auth failure: 401 (not signed in) or 403 (role not allowed).
    if (auth instanceof NextResponse) return auth

    const { id } = await params
    const body = await req.json()
    const { 
      firstName,
      lastName,
      email,
      phone,
      role,
      isActive,
      storeId
    } = body

    // Check if user exists
    const existingUser = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        role: true
      }
    })
    
    if (!existingUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    // Check if email is being changed and if it already exists
    if (email && email !== existingUser.email) {
      const emailExists = await prisma.user.findUnique({
        where: { email },
        select: { id: true }
      })
      
      if (emailExists) {
        return NextResponse.json({ error: 'User with this email already exists' }, { status: 400 })
      }
    }

    // Verified (OTP) numbers can't be changed or cleared here; no number may collide with another account.
    const phoneValue = await checkAdminPhoneEdit(prisma, { userId: id, phone })

    const updateData: {
      firstName?: string;
      lastName?: string;
      email?: string;
      phone?: string;
      role?: UserRole;
      isActive?: boolean;
    } = {}
    
    // Update basic user info
    if (firstName !== undefined) updateData.firstName = firstName
    if (lastName !== undefined) updateData.lastName = lastName
    if (email !== undefined) updateData.email = email
    if (phoneValue !== undefined) updateData.phone = phoneValue
    if (role !== undefined) updateData.role = role as UserRole
    if (isActive !== undefined) updateData.isActive = isActive

    const updatedUser = await prisma.user.update({
      where: { id },
      data: updateData,
      select: userResponseSelect
    })

    // Handle role-specific assignments

    if (role === 'STORE_ADMIN' && storeId) {
      // Update store to use this admin
      await prisma.store.update({
        where: { id: storeId },
        data: { adminId: updatedUser.id }
      })
    }

    return NextResponse.json(updatedUser)
  } catch (err) {
    if (err instanceof PhoneConflictError) return NextResponse.json({ error: err.message, code: err.code, field: 'phone' }, { status: err.status })
    console.error('user PUT error', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : 'failed' }, { status: 500 })
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdminHybrid(req, ['SUPER_ADMIN'])
    // Return any auth failure: 401 (not signed in) or 403 (role not allowed).
    if (auth instanceof NextResponse) return auth

    const { id } = await params
    const body = await req.json()
    const { isActive } = body

    // Check if user exists
    const existingUser = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        role: true
      }
    })
    
    if (!existingUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    // Prevent deactivating super admin
    if (existingUser.role === 'SUPER_ADMIN' && isActive === false) {
      return NextResponse.json({ error: 'Cannot deactivate super admin users' }, { status: 400 })
    }

    const updatedUser = await prisma.user.update({
      where: { id },
      data: { isActive },
      select: userResponseSelect
    })

    return NextResponse.json(updatedUser)
  } catch (err) {
    console.error('user PATCH error', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : 'failed' }, { status: 500 })
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    // Super admin only. Return ANY auth failure (401 unauthenticated, 403 wrong role) —
    // previously only 401 was returned, so a signed-in store admin fell through.
    const auth = await requireAdminHybrid(req, ['SUPER_ADMIN'])
    if (auth instanceof NextResponse) return auth

    const { id } = await params

    // Check if user exists (single-store schema: no franchise relations)
    const existingUser = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        role: true,
        managedStores: {
          select: {
            id: true
          }
        },
        wallet: { select: { id: true } },
        referralReceived: { select: { id: true } },
        _count: {
          select: {
            orders: true,
            pickupOrders: true,
            deliveryOrders: true,
            addresses: true,
            carts: true,
            subscriptions: true,
            referralsSent: true,
            loyaltyPoints: true,
            inventoryItemsCreated: true,
            inventoryMovements: true,
            activities: true,
            couponsCreated: true,
            couponRedemptions: true,
            payments: true
          }
        }
      }
    })
    
    if (!existingUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    // Check if user is a SUPER_ADMIN
    if (existingUser.role === 'SUPER_ADMIN') {
      return NextResponse.json({ 
        error: 'Cannot delete super admin users' 
      }, { status: 400 })
    }

    // Check if user has orders
    if (existingUser._count.orders > 0) {
      return NextResponse.json({ 
        error: 'Cannot delete user with existing orders. Please transfer orders first.' 
      }, { status: 400 })
    }

    // Check if user manages stores
    if (existingUser.managedStores.length > 0) {
      return NextResponse.json({
        error: 'Cannot delete user who manages stores. Please assign a new manager first.'
      }, { status: 400 })
    }

    // Other records that reference this user without ON DELETE CASCADE. Deleting would
    // fail on a foreign key, and we never cascade-delete business data — block instead.
    const counts = existingUser._count
    const blockers: string[] = []
    if (counts.pickupOrders + counts.deliveryOrders > 0) blockers.push('rider order assignments')
    if (counts.addresses > 0) blockers.push('addresses')
    if (counts.carts > 0) blockers.push('carts')
    if (counts.subscriptions > 0) blockers.push('subscriptions')
    if (existingUser.wallet) blockers.push('a wallet')
    if (counts.loyaltyPoints > 0) blockers.push('loyalty points')
    if (counts.referralsSent > 0 || existingUser.referralReceived) blockers.push('referrals')
    if (counts.inventoryItemsCreated + counts.inventoryMovements > 0) blockers.push('inventory records')
    if (counts.activities > 0) blockers.push('activity history')
    if (counts.couponRedemptions > 0) blockers.push('coupon redemptions')
    if (counts.couponsCreated > 0) blockers.push('coupons they created')
    if (counts.payments > 0) blockers.push('payment records')
    if (blockers.length > 0) {
      return NextResponse.json({
        error: `Cannot delete user with existing ${blockers.join(', ')}. Deactivate the user instead.`
      }, { status: 400 })
    }

    try {
      await prisma.user.delete({
        where: { id }
      })
    } catch (deleteError) {
      // A related record created after the checks above (foreign key violation).
      if (deleteError instanceof Prisma.PrismaClientKnownRequestError && deleteError.code === 'P2003') {
        return NextResponse.json({
          error: 'Cannot delete user because other records still reference them. Deactivate the user instead.'
        }, { status: 409 })
      }
      throw deleteError
    }

    return NextResponse.json({ success: true, message: 'User deleted successfully' })
  } catch (err) {
    console.error('user DELETE error', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : 'failed' }, { status: 500 })
  }
}
