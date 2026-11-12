/**
 * Walk-in order helpers (client + server safe — no Prisma imports).
 *
 * Walk-in orders reuse the existing Order/OrderItem models. They are tagged by
 * creating/reusing an Address titled WALK_IN_ADDRESS_TITLE (the store's own address)
 * and by a WALK_IN_NOTE prefix in specialInstructions, so no schema change is needed.
 *
 * WhatsApp: the site's existing WhatsApp integration is click-to-chat links
 * (https://api.whatsapp.com/send?phone=...). There is no server-side sender, so the
 * bill is delivered by opening WhatsApp with the message pre-filled; staff press Send.
 */

export const WALK_IN_ADDRESS_TITLE = 'Walk-in'
export const WALK_IN_NOTE = '[Walk-in Order]'

type MaybeWalkIn = {
  address?: { title?: string | null } | null
  specialInstructions?: string | null
}

export function isWalkInOrder(order: MaybeWalkIn | null | undefined): boolean {
  if (!order) return false
  return (
    order.address?.title === WALK_IN_ADDRESS_TITLE ||
    (order.specialInstructions ?? '').startsWith(WALK_IN_NOTE)
  )
}

/** Digits only. */
export function phoneDigits(phone: string): string {
  return (phone || '').replace(/\D/g, '')
}

/**
 * Validate an Indian mobile / WhatsApp number and return the 10-digit local form,
 * or null if invalid. Accepts "98884 77748", "+91 98884 77748", "09888477748".
 */
export function normalizeIndianMobile(phone: string): string | null {
  let d = phoneDigits(phone)
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  return /^[6-9]\d{9}$/.test(d) ? d : null
}

/** International form expected by WhatsApp click-to-chat (e.g. 919888477748). */
export function toWhatsAppNumber(localTenDigit: string): string {
  return `91${localTenDigit}`
}

/** Same click-to-chat endpoint format already used in Header/contact page. */
export function buildWhatsAppSendUrl(localTenDigit: string, text: string): string {
  return `https://api.whatsapp.com/send/?phone=${toWhatsAppNumber(localTenDigit)}&text=${encodeURIComponent(text)}&type=phone_number&app_absent=0`
}

export interface WalkInBillLine {
  name: string
  quantity: number
  unitPrice: number
  lineTotal: number
}

export interface WalkInBill {
  orderNumber: string
  customerName: string
  storeName: string
  storePhone?: string | null
  createdAt: string | Date
  lines: WalkInBillLine[]
  subtotal: number
  discount: number
  /** Coupon code applied (if any): shown on the bill. */
  couponCode?: string | null
  tax: number
  total: number
  paymentStatus: string
  status: string
}

export function formatINR(value: number): string {
  return `₹${Number(value || 0).toFixed(2)}`
}

/** Plain-text bill suitable for a WhatsApp message. */
export function buildWalkInBillMessage(bill: WalkInBill): string {
  const date = new Date(bill.createdAt)
  const when = date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

  const lines = bill.lines.map(
    (l, i) => `${i + 1}. ${l.name}\n    ${l.quantity} x ${formatINR(l.unitPrice)} = ${formatINR(l.lineTotal)}`
  )

  const out = [
    `*Washland - Order Bill*`,
    ``,
    `Order ID: *${bill.orderNumber}*`,
    `Customer: ${bill.customerName}`,
    `Store: ${bill.storeName}`,
    `Date: ${when}`,
    ``,
    `*Items*`,
    ...lines,
    ``,
    `Subtotal: ${formatINR(bill.subtotal)}`,
  ]
  if (bill.discount > 0) {
    out.push(
      bill.couponCode
        ? `Discount (coupon ${bill.couponCode}): -${formatINR(bill.discount)}`
        : `Discount: -${formatINR(bill.discount)}`
    )
  }
  if (bill.tax > 0) out.push(`Tax: ${formatINR(bill.tax)}`)
  out.push(
    `*Total: ${formatINR(bill.total)}*`,
    ``,
    `Payment: ${bill.paymentStatus}`,
    `Order status: ${bill.status}`,
  )
  if (bill.storePhone) out.push(``, `Questions? Call ${bill.storePhone}`)
  out.push(`Thank you for choosing Washland!`)
  return out.join('\n')
}
