/**
 * Linking a server-verified phone number to customer accounts.
 *
 * Rules
 *  - A verified number belongs to at most one account (users.verifiedPhone is UNIQUE, E.164).
 *  - Legacy rows may store the same number in other formats (legacyPhoneVariants).
 *  - Only a walk-in PLACEHOLDER account (staff-created, no self-chosen credentials) is linked
 *    automatically: exactly one unverified placeholder with that number → linked (verifiedPhone set);
 *    its id, orders and coupon redemptions are untouched, so history and limits are preserved.
 *  - A legacy self-registered account whose phone was never verified is NEVER linked or signed into
 *    by OTP: its stored number was typed by someone and proves nothing. Its owner signs in with the
 *    password and verifies the number from the profile page (PHONE_CHANGE).
 *  - Several candidates → AMBIGUOUS: nothing is merged or changed; the caller must stop and the
 *    number is reported for manual review (scripts/report-duplicate-phones.js).
 */
import { Prisma } from "@prisma/client"
import { legacyPhoneVariants, normalizeIndianMobileE164 } from "@/lib/phone"

type Db = Prisma.TransactionClient

export const WALKIN_PLACEHOLDER_EMAIL_DOMAIN = "@walkin.washland.invalid"
export const isPlaceholderEmail = (email: string | null | undefined) => Boolean(email && email.endsWith(WALKIN_PLACEHOLDER_EMAIL_DOMAIN))

export class AmbiguousPhoneError extends Error {
  readonly status = 409
  readonly code = "AMBIGUOUS_PHONE"
  constructor(readonly userIds: string[]) {
    super("More than one account uses this phone number. It has been flagged for manual review; please contact support.")
    this.name = "AmbiguousPhoneError"
  }
}

export function findVerifiedCustomer(db: Db, e164: string) {
  return db.user.findFirst({ where: { verifiedPhone: e164, role: "CUSTOMER" }, select: { id: true, firstName: true, lastName: true, email: true, isActive: true } })
}

/** Unverified legacy CUSTOMER rows whose stored phone matches this number in any known format. */
export function findLegacyCustomers(db: Db, e164: string) {
  return db.user.findMany({
    where: { role: "CUSTOMER", verifiedPhone: null, phone: { in: legacyPhoneVariants(e164) } },
    select: { id: true, email: true, firstName: true, lastName: true, isActive: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  })
}

/** Any OTHER account (any role) already using this number, verified or legacy. */
export async function phoneUsedByAnotherAccount(db: Db, e164: string, exceptUserId: string) {
  const hit = await db.user.findFirst({
    where: { id: { not: exceptUserId }, OR: [{ verifiedPhone: e164 }, { phone: { in: legacyPhoneVariants(e164) } }] },
    select: { id: true },
  })
  return Boolean(hit)
}

/**
 * For a number that was JUST verified: return the customer it belongs to, linking a single
 * legacy account if needed. Returns null when no customer account exists yet.
 */
export async function resolveCustomerForVerifiedPhone(tx: Db, e164: string) {
  const verified = await findVerifiedCustomer(tx, e164)
  if (verified) return verified
  const legacy = await findLegacyCustomers(tx, e164)
  if (legacy.length > 1) throw new AmbiguousPhoneError(legacy.map((u) => u.id))
  if (legacy.length === 1 && isPlaceholderEmail(legacy[0].email)) {
    return tx.user.update({
      where: { id: legacy[0].id },
      data: { verifiedPhone: e164, phoneVerifiedAt: new Date() },
      select: { id: true, firstName: true, lastName: true, email: true, isActive: true },
    })
  }
  return null
}

/** True when OTP can sign into this number: an active verified customer, or exactly one legacy walk-in placeholder. */
export async function isOtpLoginable(db: Db, e164: string) {
  const verified = await findVerifiedCustomer(db, e164)
  if (verified) return verified.isActive
  const legacy = await findLegacyCustomers(db, e164)
  return legacy.length === 1 && legacy[0].isActive && isPlaceholderEmail(legacy[0].email)
}

export class PhoneConflictError extends Error {
  readonly status = 409
  readonly code = "PHONE_CONFLICT"
}

/**
 * Admin edits of users.phone. A verified number is the customer's login identity, so admins can't
 * change or clear it (the customer changes it with OTP from their profile), and no account may be
 * given a number another account already uses (verified or legacy).
 * Returns the value to store (E.164 when parseable), or undefined when nothing should change.
 */
export async function checkAdminPhoneEdit(db: Db, input: { userId: string | null; phone: unknown }) {
  if (input.phone === undefined) return undefined
  const raw = typeof input.phone === "string" ? input.phone.trim() : input.phone === null ? "" : null
  if (raw === null) throw new PhoneConflictError("Invalid phone number")
  const e164 = raw ? normalizeIndianMobileE164(raw) : null
  if (input.userId) {
    const current = await db.user.findUnique({ where: { id: input.userId }, select: { verifiedPhone: true } })
    if (current?.verifiedPhone) {
      if (e164 === current.verifiedPhone) return undefined
      throw new PhoneConflictError("This mobile number is OTP-verified. Only the customer can change it, from their profile with a new OTP.")
    }
  }
  if (e164 && (await phoneUsedByAnotherAccount(db, e164, input.userId ?? "__none__"))) {
    throw new PhoneConflictError("Another account already uses this mobile number.")
  }
  return e164 ?? raw
}
