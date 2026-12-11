/**
 * Shareable invoice links (server-only).
 *
 * `/invoice/<orderId>?t=<token>` is a public, read-only bill page. The token is an HMAC of the order id with the
 * server secret, so links can't be guessed or enumerated, and no database column is needed. Rotating
 * NEXTAUTH_SECRET invalidates every link that was shared.
 */
import { createHmac, timingSafeEqual } from "crypto"

function secret(): string | null {
  return process.env.INVOICE_LINK_SECRET || process.env.NEXTAUTH_SECRET || null
}

export function invoiceToken(orderId: string): string | null {
  const key = secret()
  if (!key || !orderId) return null
  return createHmac("sha256", key).update(`invoice:${orderId}`).digest("base64url").slice(0, 32)
}

export function verifyInvoiceToken(orderId: string, token: unknown): boolean {
  if (typeof token !== "string" || token.length !== 32) return false
  const expected = invoiceToken(orderId)
  if (!expected) return false
  return timingSafeEqual(Buffer.from(expected), Buffer.from(token))
}

/** Relative invoice path, or null when no signing secret is configured. */
export function invoicePath(orderId: string): string | null {
  const t = invoiceToken(orderId)
  return t ? `/invoice/${encodeURIComponent(orderId)}?t=${t}` : null
}

/** Absolute invoice URL for server-sent messages. */
export function invoiceUrl(orderId: string, origin: string | null | undefined): string | null {
  const path = invoicePath(orderId)
  if (!path) return null
  const base = (origin || process.env.NEXTAUTH_URL || "").replace(/\/+$/, "")
  return base ? `${base}${path}` : path
}
