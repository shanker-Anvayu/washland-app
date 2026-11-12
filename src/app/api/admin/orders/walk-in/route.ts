import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireAdminHybrid } from '@/lib/hybrid-auth'
import { assertStoreInScope, getScope, isStoreScopeError } from '@/lib/scope'
import { computeOrderTotals } from '@/lib/order-totals'
import { parseWalkInItems, priceWalkInItems } from '@/lib/walk-in-pricing'
import { isCouponError, normalizeCouponCode, recordCouponRedemptionInTx, redeemCouponInTx } from '@/lib/coupons'
import { hashPassword } from '@/lib/password'
import { consumeVerificationToken, isOtpError, otpErrorBody } from '@/lib/otp'
import { AmbiguousPhoneError, findVerifiedCustomer, resolveCustomerForVerifiedPhone } from '@/lib/phone-accounts'
import { logActivity } from '@/lib/activity-logger'
import {
  WALK_IN_ADDRESS_TITLE,
  WALK_IN_NOTE,
  buildWalkInBillMessage,
  buildWhatsAppSendUrl,
  normalizeIndianMobile,
  type WalkInBill,
} from '@/lib/walk-in'

const orderInclude = {
  user: { select: { id: true, firstName: true, lastName: true, phone: true } },
  store: { select: { id: true, name: true, phone: true } },
  address: true,
  items: { include: { service: { select: { id: true, name: true } } } },
  couponRedemption: { select: { codeSnapshot: true, status: true } },
} satisfies Prisma.OrderInclude

type WalkInOrder = Prisma.OrderGetPayload<{ include: typeof orderInclude }>

function toBill(order: WalkInOrder, customerName: string): WalkInBill {
  return {
    orderNumber: order.orderNumber,
    customerName,
    storeName: order.store.name,
    storePhone: order.store.phone,
    createdAt: order.createdAt,
    lines: order.items.map((i) => ({
      name: i.service.name,
      quantity: i.quantity,
      unitPrice: Number(i.unitPrice),
      lineTotal: Number(i.lineTotal),
    })),
    subtotal: Number(order.subtotal),
    discount: Number(order.discount),
    couponCode: order.couponRedemption?.codeSnapshot ?? null,
    tax: Number(order.tax),
    total: Number(order.totalAmount),
    paymentStatus: order.paymentStatus,
    status: order.status,
  }
}

function respond(order: WalkInOrder, customerName: string, phone: string, duplicate: boolean) {
  const bill = toBill(order, customerName)
  const message = buildWalkInBillMessage(bill)
  return NextResponse.json({
    success: true,
    duplicate,
    order: { id: order.id, orderNumber: order.orderNumber, status: order.status, paymentStatus: order.paymentStatus, storeId: order.storeId },
    bill,
    whatsapp: {
      // Existing integration is click-to-chat: nothing is sent server-side.
      mode: 'click_to_chat',
      phone,
      message,
      url: buildWhatsAppSendUrl(phone, message),
    },
  })
}

/**
 * POST /api/admin/orders/walk-in
 * Body: { storeId, customerName, phone, items: [{ serviceId, quantity }], idempotencyKey, notes?, couponCode?, otpToken? }
 * otpToken (from /api/otp/verify, purpose WALK_IN) is required unless the number belongs to an already-verified customer.
 * Prices and any coupon discount are always resolved server-side; client amounts are ignored.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAdminHybrid(request, ['SUPER_ADMIN', 'STORE_ADMIN'])
  if (auth instanceof NextResponse) return auth
  const scope = getScope(auth)

  let body: any
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const storeId = typeof body?.storeId === 'string' ? body.storeId : ''
  const customerName = typeof body?.customerName === 'string' ? body.customerName.trim().replace(/\s+/g, ' ') : ''
  const phone = normalizeIndianMobile(typeof body?.phone === 'string' ? body.phone : '')
  const idempotencyKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey.slice(0, 100) : ''
  const notes = typeof body?.notes === 'string' ? body.notes.trim().slice(0, 500) : ''
  // Optional coupon: only the CODE is read; discount amounts from the browser are ignored.
  const couponCode = normalizeCouponCode(body?.couponCode)

  if (!storeId) return NextResponse.json({ error: 'storeId is required' }, { status: 400 })
  if (customerName.length < 2 || customerName.length > 100) {
    return NextResponse.json({ error: 'Enter the customer name (2–100 characters)' }, { status: 400 })
  }
  if (!phone) {
    return NextResponse.json({ error: 'Enter a valid 10-digit Indian mobile/WhatsApp number' }, { status: 400 })
  }
  if (!idempotencyKey) return NextResponse.json({ error: 'idempotencyKey is required' }, { status: 400 })

  // Validate + merge duplicate lines for the same service.
  const parsedItems = parseWalkInItems(body?.items)
  if (!parsedItems.ok) return NextResponse.json({ error: parsedItems.error }, { status: parsedItems.status })

  try {
    await assertStoreInScope(storeId, scope)
  } catch (scopeError) {
    if (isStoreScopeError(scopeError)) {
      return NextResponse.json({ error: scopeError.message }, { status: 403 })
    }
    throw scopeError
  }

  // Resolve prices with the existing pricing rules (store override → franchise default → base).
  const pricing = await priceWalkInItems(storeId, parsedItems.qtyByService)
  if (!pricing.ok) return NextResponse.json({ error: pricing.error }, { status: pricing.status })
  const { prepared, computedItems, totals } = pricing

  const store = await prisma.store.findFirst({
    where: { id: storeId, isActive: true },
    select: { id: true, name: true, address: true, city: true, state: true, zipCode: true },
  })
  if (!store) return NextResponse.json({ error: 'Store not found or inactive' }, { status: 404 })

  const [firstName, ...rest] = customerName.split(' ')
  const lastName = rest.join(' ') || '-'

  // Hashed outside the transaction (bcrypt is slow); only used if a new customer is needed.
  const placeholderPasswordHash = await hashPassword(randomBytes(24).toString('hex'))

  try {
    const result = await prisma.$transaction(async (tx) => {
      // 0. Serialise concurrent submissions (double-clicks, retries) for the same submission
      //    and the same phone number. Transaction-scoped Postgres advisory locks, auto-released.
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${'walkin-key:' + idempotencyKey}))`
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${'walkin-phone:' + phone}))`

      // 1. Idempotency: the same submission never creates a second order (or customer).
      const already = await tx.order.findFirst({
        where: { idempotencyKey, storeId: store.id },
        include: orderInclude,
      })
      if (already) return { order: already, duplicate: true }

      // 2. Customer — the mobile number must be OTP-verified before any order is created.
      //    A customer whose number is already verified is reused without a new OTP. Otherwise the
      //    request must carry a one-time WALK_IN token bound to THIS employee and THIS store.
      const e164 = `+91${phone}`
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${'phone:' + e164}))`
      let customer: { id: string } | null = await findVerifiedCustomer(tx, e164)
      if (!customer) {
        await consumeVerificationToken(tx, {
          token: body?.otpToken,
          purpose: 'WALK_IN',
          phone: e164,
          binding: { employeeId: scope.userId, storeId: store.id },
        })
        // Exactly one earlier walk-in placeholder → linked; several → manual review. A legacy
        // self-registered account with this unverified number is never linked (a new placeholder is used).
        customer = await resolveCustomerForVerifiedPhone(tx, e164)
      }
      if (!customer) {
        // Placeholder login credentials: unusable random password, non-routable email.
        // The customer can claim this account later by signing up with the same (OTP-verified) number.
        const email = `walkin-${phone}-${randomBytes(3).toString('hex')}@walkin.washland.invalid`
        customer = await tx.user.create({
          data: {
            email,
            password: placeholderPasswordHash,
            firstName,
            lastName,
            phone: e164,
            verifiedPhone: e164,
            phoneVerifiedAt: new Date(),
            role: 'CUSTOMER',
          },
          select: { id: true },
        })
      }

      // 3. Walk-in "address" = the store itself (Order.addressId is required).
      let address = await tx.address.findFirst({
        where: { userId: customer.id, title: WALK_IN_ADDRESS_TITLE, street: store.address, zipCode: store.zipCode },
        select: { id: true },
      })
      if (!address) {
        address = await tx.address.create({
          data: {
            userId: customer.id,
            title: WALK_IN_ADDRESS_TITLE,
            street: store.address,
            city: store.city,
            state: store.state,
            zipCode: store.zipCode,
            isDefault: false,
          },
          select: { id: true },
        })
      }

      // 4. Coupon (optional): validated + locked here; limits are shared with online orders
      //    because the customer is the same User record (matched by phone).
      const coupon = couponCode
        ? await redeemCouponInTx(tx, { code: couponCode, subtotal: totals.subtotal, channel: 'WALK_IN', userId: customer.id })
        : null
      const finalTotals = coupon
        ? computeOrderTotals(computedItems, { currency: totals.currency, discount: coupon.discount })
        : totals

      // 5. Order — same order-number convention and totals logic as existing admin orders.
      const orderNumber = `WL-${Date.now()}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`
      const created = await tx.order.create({
        data: {
          orderNumber,
          idempotencyKey,
          userId: customer.id,
          storeId: store.id,
          addressId: address.id,
          currency: finalTotals.currency,
          subtotal: finalTotals.subtotal,
          discount: finalTotals.discount,
          tax: finalTotals.tax,
          total: finalTotals.total,
          totalAmount: finalTotals.totalAmount,
          specialInstructions: notes ? `${WALK_IN_NOTE} ${notes}` : WALK_IN_NOTE,
          items: {
            create: prepared.map((p, i) => ({
              serviceId: p.serviceId,
              quantity: computedItems[i].quantity,
              unitPrice: computedItems[i].unitPrice,
              lineTotal: computedItems[i].lineTotal,
              price: computedItems[i].unitPrice,
              notes: '',
            })),
          },
        },
        select: { id: true },
      })
      if (coupon) {
        await recordCouponRedemptionInTx(tx, {
          coupon: coupon.coupon,
          userId: customer.id,
          orderId: created.id,
          discount: coupon.discount,
          channel: 'WALK_IN',
        })
      }
      const order = await tx.order.findUniqueOrThrow({ where: { id: created.id }, include: orderInclude })
      return { order, duplicate: false }
    })

    if (!result.duplicate) {
      await logActivity({
        type: 'ORDER_PLACED',
        description: `Walk-in order ${result.order.orderNumber} placed for ₹${result.order.totalAmount}`,
        userId: result.order.userId,
        metadata: {
          orderId: result.order.id,
          orderNumber: result.order.orderNumber,
          totalAmount: result.order.totalAmount,
          storeId: result.order.storeId,
          storeName: result.order.store.name,
          customerName,
          walkIn: true,
          createdBy: scope.userId,
          couponCode: result.order.couponRedemption?.codeSnapshot ?? null,
          discount: Number(result.order.discount),
        },
      })
    }

    return respond(result.order, customerName, phone, result.duplicate)
  } catch (err) {
    // Invalid / expired / exhausted coupon: transaction rolled back, nothing written.
    if (isCouponError(err)) {
      return NextResponse.json({ error: err.message, couponError: err.code }, { status: 400 })
    }
    if (isOtpError(err)) return NextResponse.json(otpErrorBody(err), { status: err.status })
    if (err instanceof AmbiguousPhoneError) {
      console.warn('walk-in: phone matches several customer accounts; manual review needed', err.userIds)
      return NextResponse.json({ error: err.message, code: err.code }, { status: 409 })
    }
    // A concurrent duplicate submission can hit the unique (userId, idempotencyKey) constraint.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      const existing = await prisma.order.findFirst({ where: { idempotencyKey }, include: orderInclude })
      if (existing) return respond(existing, customerName, phone, true)
    }
    console.error('Walk-in order creation failed:', err)
    return NextResponse.json({ error: 'Failed to create walk-in order' }, { status: 500 })
  }
}
