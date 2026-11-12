/**
 * Indian mobile number normalisation (E.164).
 *
 * Canonical form: "+91XXXXXXXXXX" (10-digit Indian mobile starting 6-9).
 * Accepts common inputs: "98765 43210", "+91 98765-43210", "919876543210", "09876543210".
 *
 * Existing rows may still hold legacy formats, so lookups that must match old data use
 * legacyPhoneVariants(). Uniqueness is enforced only on the new `verifiedPhone` column
 * (always E.164), never by rewriting existing records.
 */

export function normalizeIndianMobileE164(input: unknown): string | null {
  if (typeof input !== "string" && typeof input !== "number") return null
  let digits = String(input).replace(/\D/g, "")
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2)
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1)
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null
}

/** "+919876543210" -> "9876543210" */
export function e164ToLocal(e164: string): string {
  return e164.replace(/^\+91/, "")
}

/** "+919876543210" -> "919876543210" (the format MSG91 expects: country code, no "+") */
export function e164ToMsg91(e164: string): string {
  return e164.replace(/^\+/, "")
}

/** Formats that existing (pre-normalisation) rows may contain for the same number. */
export function legacyPhoneVariants(e164: string): string[] {
  const local = e164ToLocal(e164)
  return Array.from(new Set([e164, local, `91${local}`, `0${local}`, `+91 ${local}`, `+91-${local}`, `${local.slice(0, 5)} ${local.slice(5)}`, `+91 ${local.slice(0, 5)} ${local.slice(5)}`]))
}

/** Masked for display/logging, e.g. "+91******3210". */
export function maskPhone(e164: string): string {
  return e164.length > 6 ? `${e164.slice(0, 3)}******${e164.slice(-4)}` : "******"
}
