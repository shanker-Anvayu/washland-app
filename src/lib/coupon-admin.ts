/**
 * Super-admin coupon management helpers: strict input validation, serialisation
 * and audit-diff generation. Used only by /api/admin/coupons routes.
 */
import { Prisma, type Coupon } from "@prisma/client"
import { COUPON_CODE_PATTERN, normalizeCouponCode } from "@/lib/coupons"

export const COUPON_FIELDS = [
  "code",
  "description",
  "discountType",
  "value",
  "maxDiscount",
  "minOrderValue",
  "startsAt",
  "expiresAt",
  "totalLimit",
  "perCustomerLimit",
  "allowOnline",
  "allowWalkIn",
  "isActive",
] as const

export type CouponField = (typeof COUPON_FIELDS)[number]

export interface CouponInput {
  code: string
  description: string | null
  discountType: "PERCENTAGE" | "FIXED"
  value: Prisma.Decimal
  maxDiscount: Prisma.Decimal | null
  minOrderValue: Prisma.Decimal | null
  startsAt: Date | null
  expiresAt: Date | null
  totalLimit: number | null
  perCustomerLimit: number | null
  allowOnline: boolean
  allowWalkIn: boolean
  isActive: boolean
}

const MAX_AMOUNT = 1_000_000

const isBlank = (v: unknown) => v === null || v === undefined || v === ""

function parseAmount(v: unknown, field: string, errors: Record<string, string>, opts: { min: number; allowZero?: boolean }) {
  if (isBlank(v)) return null
  // Accept numbers, numeric strings, and stored Decimal values (PATCH merges over the existing row).
  const n =
    typeof v === "number"
      ? v
      : typeof v === "string"
        ? Number(v.trim())
        : v instanceof Prisma.Decimal || (typeof v === "object" && v !== null && "toNumber" in v)
          ? Number(String(v))
          : NaN
  if (!Number.isFinite(n)) {
    errors[field] = "Must be a number"
    return null
  }
  if (opts.allowZero ? n < opts.min : n <= opts.min) {
    errors[field] = opts.allowZero ? `Must be ${opts.min} or more` : `Must be greater than ${opts.min}`
    return null
  }
  if (n > MAX_AMOUNT) {
    errors[field] = `Must be at most ${MAX_AMOUNT}`
    return null
  }
  if (Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) {
    errors[field] = "At most 2 decimal places"
    return null
  }
  return new Prisma.Decimal(n.toFixed(2))
}

function parseLimit(v: unknown, field: string, errors: Record<string, string>) {
  if (isBlank(v)) return null
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.trim()) : NaN
  if (!Number.isInteger(n) || n < 1 || n > 1_000_000) {
    errors[field] = "Must be a whole number of at least 1"
    return null
  }
  return n
}

function parseDate(v: unknown, field: string, errors: Record<string, string>) {
  if (isBlank(v)) return null
  // Keep stored Date values exact (String(date) would drop milliseconds).
  const d = v instanceof Date ? new Date(v.getTime()) : new Date(String(v))
  if (Number.isNaN(d.getTime())) {
    errors[field] = "Invalid date"
    return null
  }
  return d
}

function parseBool(v: unknown, field: string, errors: Record<string, string>, fallback: boolean) {
  if (v === undefined) return fallback
  if (typeof v === "boolean") return v
  errors[field] = "Must be true or false"
  return fallback
}

/**
 * Validate a full create payload, or a PATCH payload merged over the existing coupon.
 * Unknown fields (e.g. redemption counts, discount amounts) are ignored.
 */
export function parseCouponInput(
  body: Record<string, unknown>,
  existing?: Coupon
): { data?: CouponInput; errors?: Record<string, string> } {
  const errors: Record<string, string> = {}
  const has = (k: CouponField) => Object.prototype.hasOwnProperty.call(body, k)
  const pick = (k: CouponField) => (has(k) ? body[k] : existing ? (existing as any)[k] : undefined)

  const code = normalizeCouponCode(pick("code"))
  if (!COUPON_CODE_PATTERN.test(code)) errors.code = "3–30 characters: letters, numbers and hyphens only"

  const descriptionRaw = pick("description")
  const description = isBlank(descriptionRaw) ? null : String(descriptionRaw).trim().slice(0, 500) || null

  const discountType = pick("discountType")
  if (discountType !== "PERCENTAGE" && discountType !== "FIXED") errors.discountType = "Must be PERCENTAGE or FIXED"

  const value = parseAmount(pick("value"), "value", errors, { min: 0 })
  if (!errors.value && value === null) errors.value = "Required"
  if (value && discountType === "PERCENTAGE" && value.gt(100)) errors.value = "Percentage cannot exceed 100"

  const maxDiscount = parseAmount(pick("maxDiscount"), "maxDiscount", errors, { min: 0 })
  if (maxDiscount && discountType === "FIXED") errors.maxDiscount = "Only applies to percentage coupons"

  const minOrderValue = parseAmount(pick("minOrderValue"), "minOrderValue", errors, { min: 0, allowZero: true })

  const startsAt = parseDate(pick("startsAt"), "startsAt", errors)
  const expiresAt = parseDate(pick("expiresAt"), "expiresAt", errors)
  if (startsAt && expiresAt && expiresAt <= startsAt) errors.expiresAt = "Expiry must be after the start date"

  const totalLimit = parseLimit(pick("totalLimit"), "totalLimit", errors)
  const perCustomerLimit = parseLimit(pick("perCustomerLimit"), "perCustomerLimit", errors)
  if (totalLimit !== null && perCustomerLimit !== null && perCustomerLimit > totalLimit) {
    errors.perCustomerLimit = "Cannot exceed the total redemption limit"
  }

  const allowOnline = parseBool(pick("allowOnline"), "allowOnline", errors, true)
  const allowWalkIn = parseBool(pick("allowWalkIn"), "allowWalkIn", errors, true)
  if (!allowOnline && !allowWalkIn) errors.allowOnline = "Enable at least one of online or walk-in"

  const isActive = parseBool(pick("isActive"), "isActive", errors, true)

  if (Object.keys(errors).length) return { errors }
  return {
    data: {
      code,
      description,
      discountType: discountType as "PERCENTAGE" | "FIXED",
      value: value as Prisma.Decimal,
      maxDiscount: discountType === "PERCENTAGE" ? maxDiscount : null,
      minOrderValue,
      startsAt,
      expiresAt,
      totalLimit,
      perCustomerLimit,
      allowOnline,
      allowWalkIn,
      isActive,
    },
  }
}

function comparable(v: unknown): string | number | boolean | null {
  if (v === null || v === undefined) return null
  if (v instanceof Prisma.Decimal) return Number(v)
  if (v instanceof Date) return v.toISOString()
  if (typeof v === "object" && v && "toNumber" in (v as any)) return Number(v as any)
  return v as string | number | boolean
}

/** Field-level changes for audit logs: { field: { from, to } }. */
export function diffCoupon(before: Coupon, after: CouponInput) {
  const changes: Record<string, { from: unknown; to: unknown }> = {}
  for (const f of COUPON_FIELDS) {
    const a = comparable((before as any)[f])
    const b = comparable((after as any)[f])
    if (a !== b) changes[f] = { from: a, to: b }
  }
  return changes
}

/** Snapshot of all managed fields for COUPON_CREATED / COUPON_DELETED logs. */
export function couponSnapshot(c: Coupon | CouponInput) {
  const out: Record<string, unknown> = {}
  for (const f of COUPON_FIELDS) out[f] = comparable((c as any)[f])
  return out
}

export function serializeCoupon(c: Coupon, usage?: { activeRedemptions: number; totalRedemptions?: number }) {
  const now = new Date()
  const status = c.deletedAt
    ? "DELETED"
    : !c.isActive
      ? "INACTIVE"
      : c.expiresAt && now > c.expiresAt
        ? "EXPIRED"
        : c.startsAt && now < c.startsAt
          ? "SCHEDULED"
          : "ACTIVE"
  return {
    id: c.id,
    code: c.code,
    description: c.description,
    discountType: c.discountType,
    value: Number(c.value),
    maxDiscount: c.maxDiscount === null ? null : Number(c.maxDiscount),
    minOrderValue: c.minOrderValue === null ? null : Number(c.minOrderValue),
    startsAt: c.startsAt,
    expiresAt: c.expiresAt,
    totalLimit: c.totalLimit,
    perCustomerLimit: c.perCustomerLimit,
    allowOnline: c.allowOnline,
    allowWalkIn: c.allowWalkIn,
    isActive: c.isActive,
    deletedAt: c.deletedAt,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    status,
    usedCount: usage?.activeRedemptions ?? 0,
    totalRedemptions: usage?.totalRedemptions ?? usage?.activeRedemptions ?? 0,
  }
}
