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
import { sendWhatsAppMessage } from '@/lib/whatsapp'
import { buildGarmentTags } from '@/lib/garment-tags'
import { serviceDisplayName } from '@/lib/pos-catalog'
import { invoiceUrl } from '@/lib/invoice-link'
import {
  WALK_IN_ADDRESS_TITLE,
  WALK_IN_NOTE,
  buildWalkInBillMessage,
  buildWhatsAppSendUrl,
  normalizeIndianMobile,
  type WalkInBill,
} from '@/lib/walk-in'

// The transaction performs ~20 sequential queries. Prisma's default interactive-transaction timeout is 5s, which a
// remote pooled database (e.g. Supabase over pgbouncer) can exceed → "Transaction already closed" → HTTP 500.
const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 }

const RETRYABLE_PRISMA_CODES = new Set(['P2028', 'P2034', 'P2024'])

/** Retry once on transient transaction failures; the idempotency key makes this safe (no duplicate orders). */
async function runWithRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && RETRYABLE_PRISMA_CODES.has(err.code)) {
      return await fn()
    }
    throw err
  }
}

const formatINRPlain = (n: number) => `₹${Number(n || 0).toFixed(2)}`

const orderInclude = {
  user: { select: { id: true, firstName: true, lastName: true, phone: true } },
  store: { select: { id: true, name: true, phone: true } },
  address: true,
  items: { include: { service: { select: { id: true, name: true, category: true, posCategory: true, uom: true } } } },
  couponRedemption: { select: { codeSnapshot: true, status: true } },
} satisfies Prisma.OrderInclude

type WalkInOrder = Prisma.OrderGetPayload<{ include: typeof orderInclude }>

function toBill(order: WalkInOrder, customerName: string, origin?: string): WalkInBill {
  return {
    orderNumber: order.orderNumber,
    customerName,
    customerPhone: order.user.phone ?? null,
    storeName: order.store.name,
    storePhone: order.store.phone,
    createdAt: order.createdAt,
    pickupDate: order.pickupDate,
    deliveryDate: order.deliveryDate,
    pickupTime: order.pickupTime,
    deliveryTime: order.deliveryTime,
    lines: order.items.map((i) => ({
      name: serviceDisplayName(i.service),
      quantity: i.quantity,
      unitPrice: Number(i.unitPrice),
      lineTotal: Number(i.lineTotal),
      uom: i.uom,
      measure: i.measure != null ? Number(i.measure) : i.quantity,
      noOfClothes: i.noOfClothes,
      remark: i.remark,
    })),
    subtotal: Number(order.subtotal),
    discount: Number(order.discount),
    couponCode: order.couponRedemption?.codeSnapshot ?? null,
    tax: Number(order.tax),
    total: Number(order.totalAmount),
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    status: order.status,
    invoiceUrl: invoiceUrl(order.id, origin),
  }
}

function toTags(order: WalkInOrder, customerName: string) {
  return buildGarmentTags(
    { orderNumber: order.orderNumber, customerName, date: order.createdAt },
    order.items.map((i) => ({
      itemName: i.service.name,
      category: i.service.category,
      posCategory: i.service.posCategory,
      uom: i.uom,
      quantity: i.quantity,
      noOfClothes: i.noOfClothes,
    }))
  )
}

/** Parse "YYYY-MM-DD" as an IST calendar day (noon IST keeps the date stable in any viewer timezone). */
function parseDateOnly(value: unknown): Date | null | 'invalid' {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'invalid'
  const d = new Date(`${value}T12:00:00+05:30`)
  return Number.isNaN(d.getTime()) ? 'invalid' : d
}

const PAYMENT_METHODS = ['CASH', 'UPI', 'CARD'] as const

class AddressNotFoundError extends Error {
  constructor() {
    super('The selected address does not belong to this customer. Choose the address again.')
    this.name = 'AddressNotFoundError'
  }
}

/** Sequential, human-friendly walk-in order numbers (e.g. 100001, 100002 …). Caller must hold the order-number lock. */
async function nextWalkInOrderNumber(tx: Prisma.TransactionClient): Promise<string> {
  const rows = await tx.$queryRaw<Array<{ n: bigint | number | string | null }>>`
    SELECT MAX(CASE WHEN "orderNumber" ~ '^[0-9]{6,12}$' THEN "orderNumber"::bigint END) AS n FROM orders`
  const last = rows[0]?.n == null ? 100000 : Number(rows[0].n)
  return String(last + 1)
}

function respond(
  order: WalkInOrder,
  customerName: string,
  phone: string,
  duplicate: boolean,
  origin: string,
  delivery: { status: string; mode: string; detail?: string } | null = null
) {
  const bill = toBill(order, customerName, origin)
  const message = buildWalkInBillMessage(bill)
  return NextResponse.json({
    success: true,
    duplicate,
    order: { id: order.id, orderNumber: order.orderNumber, status: order.status, paymentStatus: order.paymentStatus, paymentMethod: order.paymentMethod, storeId: order.storeId },
    bill,
    whatsapp: {
      // Automatic dispatch result (null for an already-created duplicate) + the manual wa.me share link.
      mode: 'click_to_chat',
      phone,
      message,
      url: buildWhatsAppSendUrl(phone, message),
      delivery,
    },
    tags: toTags(order, customerName),
  })
}

/**
 * POST /api/admin/orders/walk-in
 * Body: { storeId, customerName, phone, items: [{ serviceId, measure (No / Kg), noOfClothes?, remark? }], idempotencyKey,
 *        notes?, couponCode?, otpToken?, pickupDate?, deliveryDate? (YYYY-MM-DD), pickupTime?, deliveryTime?,
 *        paymentMethod? (CASH|UPI|CARD), markPaid?, addressId? }
 * addressId (optional) must be one of the customer's own saved addresses (pickup / delivery at home); without it the
 * order is booked at the store counter (the store's own address, title "Walk-in").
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

  const pickupDate = parseDateOnly(body?.pickupDate)
  const deliveryDate = parseDateOnly(body?.deliveryDate)
  if (pickupDate === 'invalid' || deliveryDate === 'invalid') {
    return NextResponse.json({ error: 'Dates must be in YYYY-MM-DD format' }, { status: 400 })
  }
  if (pickupDate && deliveryDate && deliveryDate < pickupDate) {
    return NextResponse.json({ error: 'Delivery date cannot be before the pickup date' }, { status: 400 })
  }
  const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) || null : null)
  const pickupTime = clean(body?.pickupTime, 40)
  const deliveryTime = clean(body?.deliveryTime, 40)
  const paymentMethod = PAYMENT_METHODS.find((m) => m === String(body?.paymentMethod ?? '').toUpperCase()) ?? null
  if (body?.paymentMethod && !paymentMethod) {
    return NextResponse.json({ error: 'paymentMethod must be CASH, UPI or CARD' }, { status: 400 })
  }
  const markPaid = body?.markPaid === true
  const requestedAddressId = typeof body?.addressId === 'string' && body.addressId.trim() ? body.addressId.trim().slice(0, 64) : null
  const origin = request.nextUrl.origin
  if (markPaid && !paymentMethod) {
    return NextResponse.json({ error: 'Choose a payment method (Cash, UPI or Card) to mark the order as paid' }, { status: 400 })
  }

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
  const pricing = await priceWalkInItems(storeId, parsedItems.lines)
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
    const txResult = await runWithRetry(() => prisma.$transaction(async (tx) => {
      // 0. Serialise concurrent submissions (double-clicks, retries) for the same submission
      //    and the same phone number. Transaction-scoped Postgres advisory locks, auto-released.
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${'walkin-key:' + idempotencyKey}))`
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${'walkin-phone:' + phone}))`

      // 1. Idempotency: the same submission never creates a second order (or customer).
      const already = await tx.order.findFirst({
        where: { idempotencyKey, storeId: store.id },
        include: orderInclude,
      })
      if (already) return { orderId: already.id, duplicate: true }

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

      // 3. Address: a saved customer address when one was chosen (must belong to THIS customer), otherwise
      //    the walk-in "address" = the store itself (Order.addressId is required).
      let address: { id: string } | null = null
      if (requestedAddressId) {
        address = await tx.address.findFirst({ where: { id: requestedAddressId, userId: customer.id }, select: { id: true } })
        if (!address) throw new AddressNotFoundError()
      }
      if (!address) {
        address = await tx.address.findFirst({
          where: { userId: customer.id, title: WALK_IN_ADDRESS_TITLE, street: store.address, zipCode: store.zipCode },
          select: { id: true },
        })
      }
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
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${'walkin-order-number'}))`
      const orderNumber = await nextWalkInOrderNumber(tx)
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
          pickupDate,
          deliveryDate,
          pickupTime,
          deliveryTime,
          paymentMethod,
          paymentStatus: markPaid ? 'PAID' : 'PENDING',
          items: {
            create: prepared.map((p, i) => ({
              serviceId: p.serviceId,
              quantity: computedItems[i].quantity,
              unitPrice: computedItems[i].unitPrice,
              lineTotal: computedItems[i].lineTotal,
              price: computedItems[i].unitPrice,
              notes: '',
              uom: p.uom,
              measure: p.measure,
              noOfClothes: p.noOfClothes,
              remark: p.remark,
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
      return { orderId: created.id, duplicate: false }
    }, TX_OPTIONS))
    // Re-read outside the transaction so the connection is released as early as possible.
    const loaded = await prisma.order.findUniqueOrThrow({ where: { id: txResult.orderId }, include: orderInclude })
    const result = { order: loaded, duplicate: txResult.duplicate }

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

    // Automatic WhatsApp dispatch of the itemized bill (never blocks or fails the order).
    let delivery: { status: string; mode: string; detail?: string } | null = null
    if (!result.duplicate) {
      const bill = toBill(result.order, customerName, origin)
      delivery = await sendWhatsAppMessage({
        to: phone,
        text: buildWalkInBillMessage(bill),
        meta: {
          customerName,
          orderNumber: result.order.orderNumber,
          total: formatINRPlain(bill.total),
          paymentStatus: bill.paymentStatus,
        },
      })
    }

    return respond(result.order, customerName, phone, result.duplicate, origin, delivery)
  } catch (err) {
    if (err instanceof AddressNotFoundError) {
      return NextResponse.json({ error: err.message, code: 'ADDRESS_NOT_FOUND' }, { status: 400 })
    }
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
      if (existing) return respond(existing, customerName, phone, true, origin)
    }
    console.error('Walk-in order creation failed:', err)
    // `code` is a non-sensitive diagnostic (Prisma error code / error class) so a failing install can be diagnosed
    // from the browser or logs without database access. Schema drift shows up as P2021/P2022.
    const code =
      err instanceof Prisma.PrismaClientKnownRequestError
        ? err.code
        : err instanceof Error
          ? err.name
          : 'UNKNOWN'
    return NextResponse.json({ error: 'Failed to create walk-in order', code }, { status: 500 })
  }
}
