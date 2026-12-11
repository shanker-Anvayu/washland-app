/**
 * Walk-in order helpers (client + server safe — no Prisma imports).
 *
 * Walk-in orders reuse the existing Order/OrderItem models. They are tagged by
 * creating/reusing an Address titled WALK_IN_ADDRESS_TITLE (the store's own address)
 * and by a WALK_IN_NOTE prefix in specialInstructions, so no schema change is needed.
 *
 * WhatsApp: the bill is (a) sent automatically by src/lib/whatsapp.ts when a sender is configured
 * (WHATSAPP_MODE) and (b) always shareable manually through a wa.me click-to-chat link
 * pre-filled with the itemized receipt.
 */
import { serviceDisplayName } from './pos-catalog'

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

/**
 * Sanitise any phone string into the digits-only international form wa.me expects.
 * "+91 98884-77748" / "098884 77748" / "9888477748" → "919888477748". Returns "" if it can't be a mobile.
 */
export function sanitizeWaPhone(phone: string | null | undefined): string {
  let d = phoneDigits(phone ?? "")
  if (d.startsWith("00")) d = d.slice(2)
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1)
  if (d.length === 10) d = `91${d}`
  return d.length >= 11 && d.length <= 15 ? d : ""
}

/** wa.me click-to-chat link with the bill pre-filled. */
export function buildWaMeUrl(phone: string | null | undefined, text: string): string {
  const p = sanitizeWaPhone(phone)
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`
}

/** Kept for existing callers: local 10-digit number → wa.me link. */
export function buildWhatsAppSendUrl(localTenDigit: string, text: string): string {
  return buildWaMeUrl(localTenDigit, text)
}

export interface WalkInBillLine {
  name: string
  quantity: number
  unitPrice: number
  lineTotal: number
  /** "NOS" | "KG". Omitted on legacy orders (treated as NOS). */
  uom?: string
  /** Exact "No / Kg" billed. Omitted on legacy orders (falls back to quantity). */
  measure?: number | null
  noOfClothes?: number | null
  remark?: string | null
}

export interface WalkInBill {
  orderNumber: string
  customerName: string
  customerPhone?: string | null
  storeName: string
  storePhone?: string | null
  createdAt: string | Date
  pickupDate?: string | Date | null
  deliveryDate?: string | Date | null
  pickupTime?: string | null
  deliveryTime?: string | null
  lines: WalkInBillLine[]
  subtotal: number
  discount: number
  /** Coupon code applied (if any): shown on the bill. */
  couponCode?: string | null
  tax: number
  total: number
  paymentStatus: string
  paymentMethod?: string | null
  status: string
  /** Shareable invoice link (absolute, or a path the browser resolves against its origin). */
  invoiceUrl?: string | null
}

/** Amount received vs. still to collect. Orders are paid in full or not at all (paymentStatus). */
export function paidAndDue(bill: Pick<WalkInBill, "total" | "paymentStatus" | "status">): { paid: number; due: number } {
  const total = Number(bill.total || 0)
  if (bill.paymentStatus === "PAID") return { paid: total, due: 0 }
  if (bill.paymentStatus === "REFUNDED" || bill.status === "CANCELLED") return { paid: 0, due: 0 }
  return { paid: 0, due: total }
}

export function formatINR(value: number): string {
  return `₹${Number(value || 0).toFixed(2)}`
}

function fmtDate(value: string | Date | null | undefined, time?: string | null): string | null {
  if (!value) return null
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return null
  const s = d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })
  return time ? `${s}, ${time}` : s
}

/** "2.5" / "3" — no trailing zeros. */
export function formatMeasure(value: number): string {
  return String(Number(Number(value).toFixed(2)))
}

/** Quantity text for a bill line, e.g. "2.5 Kg" or "3 Nos". */
export function lineQuantityText(l: Pick<WalkInBillLine, "quantity" | "uom" | "measure">): string {
  const isKg = String(l.uom ?? "").toUpperCase() === "KG"
  const m = l.measure != null && Number(l.measure) > 0 ? Number(l.measure) : l.quantity
  return `${formatMeasure(m)} ${isKg ? "Kg" : "Nos"}`
}

/** Plain-text itemized bill suitable for a WhatsApp message. */
export function buildWalkInBillMessage(bill: WalkInBill): string {
  const when = fmtDate(bill.createdAt) ?? ""
  const pickup = fmtDate(bill.pickupDate, bill.pickupTime)
  const delivery = fmtDate(bill.deliveryDate, bill.deliveryTime)

  const lines = bill.lines.map((l, i) => {
    const extra = [
      l.noOfClothes ? `${l.noOfClothes} clothes` : null,
      l.remark ? `Remark: ${l.remark}` : null,
    ].filter(Boolean)
    return `${i + 1}. ${l.name}\n    ${lineQuantityText(l)} x ${formatINR(l.unitPrice)} = ${formatINR(l.lineTotal)}${extra.length ? `\n    (${extra.join(", ")})` : ""}`
  })

  const out = [
    `*Washland*`,
    `Order ID: *${bill.orderNumber}*`,
    `Customer: ${bill.customerName}${bill.customerPhone ? ` (${bill.customerPhone})` : ""}`,
    `Store: ${bill.storeName}`,
    `Order date: ${when}`,
  ]
  if (pickup) out.push(`Pickup: ${pickup}`)
  if (delivery) out.push(`Delivery: ${delivery}`)
  out.push(``, `*Services*`, ...lines, ``, `Subtotal: ${formatINR(bill.subtotal)}`)
  if (bill.discount > 0) {
    out.push(
      bill.couponCode
        ? `Discount (coupon ${bill.couponCode}): -${formatINR(bill.discount)}`
        : `Discount: -${formatINR(bill.discount)}`
    )
  }
  if (bill.tax > 0) out.push(`Tax: ${formatINR(bill.tax)}`)
  out.push(
    `*Grand Total: ${formatINR(bill.total)}*`,
    ``,
    `Payment: ${bill.paymentStatus}${bill.paymentMethod ? ` (${bill.paymentMethod})` : ""}`
  )
  const { paid, due } = paidAndDue(bill)
  out.push(`Paid: ${formatINR(paid)}`, `Balance due: ${formatINR(due)}`, `Order status: ${bill.status}`)
  if (bill.invoiceUrl && /^https?:\/\//.test(bill.invoiceUrl)) out.push(``, `View invoice: ${bill.invoiceUrl}`)
  if (bill.storePhone) out.push(``, `Questions? Call ${bill.storePhone}`)
  out.push(`Thank you for choosing Washland!`)
  return out.join("\n")
}

/**
 * Build a bill from an order as returned by the admin order APIs (JSON-serialised, so numbers/dates are
 * plain values). Used by "Share Bill on WhatsApp" on the order details pages for any order, not just walk-ins.
 */
export function billFromOrderJson(order: any): WalkInBill {
  const u = order?.user ?? {}
  return {
    orderNumber: String(order?.orderNumber ?? ""),
    customerName: `${u.firstName ?? ""} ${u.lastName && u.lastName !== "-" ? u.lastName : ""}`.trim() || "Customer",
    customerPhone: u.phone ?? null,
    storeName: order?.store?.name ?? "Washland",
    storePhone: order?.store?.phone ?? null,
    createdAt: order?.createdAt,
    pickupDate: order?.pickupDate ?? null,
    deliveryDate: order?.deliveryDate ?? null,
    pickupTime: order?.pickupTime ?? null,
    deliveryTime: order?.deliveryTime ?? null,
    lines: (order?.items ?? []).map((i: any) => ({
      name: i?.service?.name ? serviceDisplayName(i.service) : "Service",
      quantity: Number(i?.quantity ?? 0),
      unitPrice: Number(i?.unitPrice ?? i?.price ?? 0),
      lineTotal: Number(i?.lineTotal ?? Number(i?.price ?? 0) * Number(i?.quantity ?? 0)),
      uom: i?.uom ?? "NOS",
      measure: i?.measure != null ? Number(i.measure) : null,
      noOfClothes: i?.noOfClothes ?? null,
      remark: i?.remark ?? null,
    })),
    subtotal: Number(order?.subtotal ?? 0),
    discount: Number(order?.discount ?? 0),
    couponCode: order?.couponRedemption?.codeSnapshot ?? null,
    tax: Number(order?.tax ?? 0),
    total: Number(order?.totalAmount ?? order?.total ?? 0),
    paymentStatus: String(order?.paymentStatus ?? "PENDING"),
    paymentMethod: order?.paymentMethod ?? null,
    status: String(order?.status ?? ""),
    invoiceUrl: typeof order?.invoiceUrl === "string" ? order.invoiceUrl : null,
  }
}

type ItemLike = {
  quantity: number
  price?: number | string | null
  unitPrice?: number | string | null
  lineTotal?: number | string | null
  uom?: string | null
  measure?: number | string | null
  noOfClothes?: number | null
  remark?: string | null
}

/** Line total to display: the saved lineTotal (exact for per-kg lines); legacy rows fall back to price × quantity. */
export function itemLineTotal(i: ItemLike): number {
  const saved = Number(i.lineTotal ?? 0)
  return saved > 0 ? saved : Number(i.price ?? i.unitPrice ?? 0) * Number(i.quantity ?? 0)
}

/** "2.5 Kg · 25 clothes · SMALL" / "3 Nos" for order detail tables. */
export function itemQtyText(i: ItemLike): string {
  const base = lineQuantityText({ quantity: i.quantity, uom: i.uom ?? "NOS", measure: i.measure != null ? Number(i.measure) : null })
  const extra = [i.noOfClothes ? `${i.noOfClothes} clothes` : null, i.remark || null].filter(Boolean)
  return extra.length ? `${base} · ${extra.join(" · ")}` : base
}
