/**
 * MSG91 OTP API client (server-only). The authkey never leaves the server and is never logged.
 *
 * Endpoints (MSG91 OTP API v5, https://control.msg91.com/api/v5):
 *   Send:   POST /otp?template_id=<id>&mobile=<91XXXXXXXXXX>&otp_expiry=<minutes>   header: authkey
 *   Verify: GET  /otp/verify?otp=<code>&mobile=<91XXXXXXXXXX>                       header: authkey
 *   Resend: GET  /otp/retry?retrytype=text&mobile=<91XXXXXXXXXX>                    header: authkey
 * Responses are JSON with "type": "success" | "error" (+ "message", "request_id" on send).
 * HTTP 200 alone is NOT trusted: only an explicit {"type":"success"} counts.
 *
 * NOTE: confirm these parameters against the MSG91 dashboard's API reference when the
 * account is created (see docs/OTP_MSG91.md).
 */
import { e164ToMsg91 } from "@/lib/phone"

// Overridable only so automated tests can point the real client at a local fake server.
// Ignored in production so the authkey can only ever be sent to MSG91.
const BASE = ((process.env.NODE_ENV !== "production" && process.env.MSG91_API_BASE_URL) || "https://control.msg91.com/api/v5").replace(/\/+$/, "")
const TIMEOUT_MS = Number(process.env.MSG91_TIMEOUT_MS) > 0 ? Number(process.env.MSG91_TIMEOUT_MS) : 10_000

export class Msg91Error extends Error {
  constructor(readonly kind: "unavailable" | "rejected" | "invalid_response", message: string) {
    super(message)
    this.name = "Msg91Error"
  }
}

export function isMsg91Configured() {
  return Boolean(process.env.MSG91_AUTH_KEY && process.env.MSG91_OTP_TEMPLATE_ID)
}

async function call(method: "GET" | "POST", path: string, params: Record<string, string>) {
  const authkey = process.env.MSG91_AUTH_KEY
  if (!authkey) throw new Msg91Error("unavailable", "MSG91 is not configured")
  const url = `${BASE}${path}?${new URLSearchParams(params).toString()}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(url, {
      method,
      headers: { authkey, accept: "application/json", ...(method === "POST" ? { "content-type": "application/json" } : {}) },
      body: method === "POST" ? "{}" : undefined,
      signal: controller.signal,
      cache: "no-store",
    })
  } catch (err) {
    // Network error / timeout. Never include the URL (no secrets in it, but keep logs minimal).
    throw new Msg91Error("unavailable", err instanceof Error && err.name === "AbortError" ? "MSG91 request timed out" : "MSG91 unreachable")
  } finally {
    clearTimeout(timer)
  }
  let body: any
  try {
    body = await res.json()
  } catch {
    throw new Msg91Error("invalid_response", `MSG91 returned a non-JSON response (HTTP ${res.status})`)
  }
  if (!body || typeof body !== "object" || (body.type !== "success" && body.type !== "error")) {
    throw new Msg91Error("invalid_response", `MSG91 returned an unexpected response (HTTP ${res.status})`)
  }
  if (res.status >= 500) throw new Msg91Error("unavailable", `MSG91 service error (HTTP ${res.status})`)
  return body as { type: "success" | "error"; message?: string; request_id?: string }
}

/** Send an OTP. Returns MSG91's request_id. */
export async function msg91SendOtp(e164: string, expiryMinutes: number): Promise<{ requestId: string | null }> {
  const body = await call("POST", "/otp", {
    template_id: process.env.MSG91_OTP_TEMPLATE_ID as string,
    mobile: e164ToMsg91(e164),
    otp_expiry: String(expiryMinutes),
  })
  if (body.type !== "success") throw new Msg91Error("rejected", body.message || "MSG91 rejected the OTP request")
  return { requestId: typeof body.request_id === "string" ? body.request_id : null }
}

/** Verify an OTP. True ONLY for an explicit success response. */
export async function msg91VerifyOtp(e164: string, otp: string): Promise<boolean> {
  const body = await call("GET", "/otp/verify", { otp, mobile: e164ToMsg91(e164) })
  return body.type === "success"
}

/** Resend the current OTP by SMS. */
export async function msg91ResendOtp(e164: string): Promise<void> {
  const body = await call("GET", "/otp/retry", { retrytype: "text", mobile: e164ToMsg91(e164) })
  if (body.type !== "success") throw new Msg91Error("rejected", body.message || "MSG91 could not resend the OTP")
}
