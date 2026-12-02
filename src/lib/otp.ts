/**
 * SMS OTP service (purpose-bound, rate-limited, one-time).
 *
 * Flow: startChallenge (send) → [resendChallenge] → verifyChallenge → one-time token
 *       → consumeVerificationToken (inside the business transaction that needs proof).
 *
 * Providers (OTP_PROVIDER / auto):
 *   - "msg91": real MSG91 OTP API (needs MSG91_AUTH_KEY + MSG91_OTP_TEMPLATE_ID). MSG91 generates and
 *              verifies the code; we store only its request id.
 *   - "mock":  local development/tests only. A random code is generated per challenge, a salted hash is
 *              stored, and the code is returned to the dev UI. Impossible when NODE_ENV=production, and
 *              mock challenges/tokens are rejected in production even if present in the database.
 *   - "disabled": production without MSG91 credentials → 503.
 *
 * Never logs OTP codes, tokens or the MSG91 authkey.
 */
import crypto from "crypto"
import { Prisma, type OtpChallenge, type OtpPurpose } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { isMsg91Configured, Msg91Error, msg91ResendOtp, msg91SendOtp, msg91VerifyOtp } from "@/lib/msg91"

type Tx = Prisma.TransactionClient
export type OtpMode = "msg91" | "mock" | "demo" | "disabled"

/**
 * Demo verification code, accepted ONLY when no SMS provider is configured in production (so the app
 * can be demoed / used before MSG91 credentials exist). Never accepted for mobile-OTP LOGIN: a fixed code
 * there would let anyone sign in as any customer by phone number. Set OTP_DEMO_MODE=off to disable.
 */
export const OTP_DEMO_CODE = "123456"
const demoOrDisabled = (): OtpMode => ((process.env.OTP_DEMO_MODE || "").toLowerCase() === "off" ? "disabled" : "demo")

const isProduction = () => process.env.NODE_ENV === "production"
const num = (v: string | undefined, d: number) => (Number(v) > 0 ? Number(v) : d)

export function otpConfig() {
  return {
    expiryMinutes: num(process.env.OTP_EXPIRY_MINUTES, 5),
    maxAttempts: num(process.env.OTP_MAX_ATTEMPTS, 5),
    resendCooldownSeconds: num(process.env.OTP_RESEND_COOLDOWN_SECONDS, 60),
    maxResends: num(process.env.OTP_MAX_RESENDS, 3),
    phonePerHour: num(process.env.OTP_RATE_LIMIT_PHONE_PER_HOUR, 5),
    ipPerHour: num(process.env.OTP_RATE_LIMIT_IP_PER_HOUR, 20),
    tokenMinutes: num(process.env.OTP_VERIFICATION_TOKEN_MINUTES, 10),
    walkInTokenMinutes: num(process.env.OTP_WALKIN_TOKEN_MINUTES, 10),
  }
}

export function getOtpMode(): OtpMode {
  const requested = (process.env.OTP_PROVIDER || "").toLowerCase()
  if (requested === "mock") return isProduction() ? demoOrDisabled() : "mock"
  if (requested === "msg91") return isMsg91Configured() ? "msg91" : "disabled"
  if (isMsg91Configured()) return "msg91"
  return isProduction() ? demoOrDisabled() : "mock"
}

export class OtpError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly extra: Record<string, unknown> = {}) {
    super(message)
    this.name = "OtpError"
  }
}
export const isOtpError = (e: unknown): e is OtpError => e instanceof OtpError

const GENERIC_INVALID = "Invalid or expired verification code"

/** Client IP for rate limiting. On Vercel x-real-ip / x-forwarded-for are set by the platform. */
export function clientIp(headers: Headers): string {
  const real = headers.get("x-real-ip")
  if (real) return real.trim().slice(0, 64)
  const fwd = headers.get("x-forwarded-for")
  if (fwd) return fwd.split(",")[0].trim().slice(0, 64)
  return "unknown"
}

const pepper = () => process.env.NEXTAUTH_SECRET || "washland-otp"
const hashCode = (challengeId: string, code: string) => crypto.createHmac("sha256", pepper()).update(`${challengeId}:${code}`).digest("hex")
const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex")
const safeEq = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b)
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

export interface Binding {
  userId?: string | null
  employeeId?: string | null
  storeId?: string | null
}

function bindingMatches(ch: OtpChallenge, b: Binding) {
  if (ch.purpose === "WALK_IN") return Boolean(b.employeeId && b.storeId && ch.employeeId === b.employeeId && ch.storeId === b.storeId)
  if (ch.purpose === "PHONE_CHANGE") return Boolean(b.userId && ch.userId === b.userId)
  return true
}

async function enforceRateLimits(tx: Tx, phone: string, ip: string, purpose: OtpPurpose, cooldownKeyTime: Date | null) {
  const cfg = otpConfig()
  // Serialise concurrent sends for the same phone and IP (transaction-scoped advisory locks).
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${"otp-phone:" + phone}))`
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${"otp-ip:" + ip}))`
  const now = Date.now()
  if (cooldownKeyTime) {
    const waitMs = cooldownKeyTime.getTime() + cfg.resendCooldownSeconds * 1000 - now
    if (waitMs > 0) {
      throw new OtpError(429, "COOLDOWN", "Please wait before requesting another code", { retryAfterSeconds: Math.ceil(waitMs / 1000) })
    }
  }
  const hourAgo = new Date(now - 3600_000)
  const [byPhone, byIp] = await Promise.all([
    tx.otpSendLog.count({ where: { phone, createdAt: { gt: hourAgo } } }),
    tx.otpSendLog.count({ where: { ip, createdAt: { gt: hourAgo } } }),
  ])
  if (byPhone >= cfg.phonePerHour) throw new OtpError(429, "RATE_LIMITED", "Too many codes requested for this number. Try again later.")
  if (byIp >= cfg.ipPerHour) throw new OtpError(429, "RATE_LIMITED", "Too many code requests. Try again later.")
  await tx.otpSendLog.create({ data: { phone, ip, purpose } })
}

export interface StartResult {
  challengeId: string
  expiresInSeconds: number
  resendAfterSeconds: number
  mode: Exclude<OtpMode, "disabled">
  devCode?: string // mock mode only (never in production)
}

/** Create a challenge and deliver the OTP (unless suppressed). */
export async function startChallenge(input: { phone: string; purpose: OtpPurpose; ip: string; binding?: Binding; suppressed?: boolean }): Promise<StartResult> {
  const mode = getOtpMode()
  if (mode === "disabled") throw new OtpError(503, "OTP_UNAVAILABLE", "Phone verification is temporarily unavailable")
  if (mode === "demo" && input.purpose === "LOGIN") {
    throw new OtpError(503, "OTP_UNAVAILABLE", "Mobile OTP sign-in isn't available yet. Please sign in with your email and password.")
  }
  const cfg = otpConfig()

  const challenge = await prisma.$transaction(async (tx) => {
    const last = await tx.otpChallenge.findFirst({ where: { phone: input.phone, purpose: input.purpose }, orderBy: { lastSentAt: "desc" }, select: { lastSentAt: true } })
    await enforceRateLimits(tx, input.phone, input.ip, input.purpose, last?.lastSentAt ?? null)
    const now = new Date()
    return tx.otpChallenge.create({
      data: {
        phone: input.phone,
        purpose: input.purpose,
        provider: mode,
        suppressed: Boolean(input.suppressed),
        userId: input.binding?.userId ?? null,
        employeeId: input.binding?.employeeId ?? null,
        storeId: input.binding?.storeId ?? null,
        ip: input.ip,
        expiresAt: new Date(now.getTime() + cfg.expiryMinutes * 60_000),
        maxAttempts: cfg.maxAttempts,
        lastSentAt: now,
      },
    })
  })

  const devCode = await deliver(challenge, "send")
  return {
    challengeId: challenge.id,
    expiresInSeconds: cfg.expiryMinutes * 60,
    resendAfterSeconds: cfg.resendCooldownSeconds,
    mode,
    ...(devCode ? { devCode } : {}),
  }
}

async function deliver(ch: OtpChallenge, kind: "send" | "resend"): Promise<string | undefined> {
  if (ch.provider === "demo") {
    // No SMS is sent; the fixed demo code is verified against a salted hash like any other code.
    await prisma.otpChallenge.update({ where: { id: ch.id }, data: { codeHash: ch.suppressed || ch.purpose === "LOGIN" ? null : hashCode(ch.id, OTP_DEMO_CODE) } })
    return undefined
  }
  if (ch.provider === "mock") {
    if (isProduction()) throw new OtpError(503, "OTP_UNAVAILABLE", "Phone verification is temporarily unavailable")
    const code = String(crypto.randomInt(100000, 1000000)) // random per challenge, never hardcoded
    await prisma.otpChallenge.update({ where: { id: ch.id }, data: { codeHash: ch.suppressed ? null : hashCode(ch.id, code) } })
    return code // shown in the dev UI as "MOCK OTP"; suppressed challenges get an unusable code
  }
  if (ch.suppressed) return undefined
  try {
    if (kind === "send") {
      const { requestId } = await msg91SendOtp(ch.phone, Math.max(1, Math.ceil((ch.expiresAt.getTime() - Date.now()) / 60_000)))
      await prisma.otpChallenge.update({ where: { id: ch.id }, data: { providerRequestId: requestId } })
    } else {
      await msg91ResendOtp(ch.phone)
    }
  } catch (err) {
    if (kind === "send") await prisma.otpChallenge.update({ where: { id: ch.id }, data: { expiresAt: new Date() } }) // unusable
    const reason = err instanceof Msg91Error ? err.kind : "unavailable"
    console.error(`MSG91 ${kind} failed (${reason})`) // no phone, code or key in logs
    throw new OtpError(503, "SMS_UNAVAILABLE", "We could not send the verification code right now. Please try again shortly.")
  }
  return undefined
}

async function loadForAction(challengeId: unknown, binding: Binding) {
  const id = typeof challengeId === "string" ? challengeId : ""
  const ch = id ? await prisma.otpChallenge.findUnique({ where: { id } }) : null
  if (!ch || !bindingMatches(ch, binding)) throw new OtpError(400, "INVALID_CODE", GENERIC_INVALID)
  if (ch.provider === "mock" && isProduction()) throw new OtpError(400, "INVALID_CODE", GENERIC_INVALID)
  return ch
}

/** Resend the OTP for an open challenge (cooldown + rate limits apply). */
export async function resendChallenge(input: { challengeId: unknown; ip: string; binding?: Binding }) {
  const ch = await loadForAction(input.challengeId, input.binding ?? {})
  const cfg = otpConfig()
  if (ch.verifiedAt || ch.expiresAt <= new Date()) throw new OtpError(400, "EXPIRED", "This code has expired. Request a new one.")
  if (ch.resendCount >= cfg.maxResends) throw new OtpError(429, "RESEND_LIMIT", "Resend limit reached. Request a new code.")
  await prisma.$transaction(async (tx) => {
    await enforceRateLimits(tx, ch.phone, input.ip, ch.purpose, ch.lastSentAt)
    await tx.otpChallenge.update({ where: { id: ch.id }, data: { resendCount: { increment: 1 }, lastSentAt: new Date() } })
  })
  const devCode = await deliver(ch, "resend")
  return { challengeId: ch.id, resendAfterSeconds: cfg.resendCooldownSeconds, mode: ch.provider as "msg91" | "mock" | "demo", ...(devCode ? { devCode } : {}) }
}

/** Verify a code. On success returns a one-time token bound to purpose + phone (+ binding). */
export async function verifyChallenge(input: { challengeId: unknown; code: unknown; binding?: Binding }) {
  const ch = await loadForAction(input.challengeId, input.binding ?? {})
  if (ch.verifiedAt) throw new OtpError(400, "INVALID_CODE", GENERIC_INVALID) // replay
  if (ch.expiresAt <= new Date()) throw new OtpError(400, "EXPIRED", "This code has expired. Request a new one.")

  // Count the attempt BEFORE checking, atomically (concurrent guesses cannot exceed the limit).
  const counted = await prisma.otpChallenge.updateMany({
    where: { id: ch.id, verifiedAt: null, attempts: { lt: ch.maxAttempts } },
    data: { attempts: { increment: 1 } },
  })
  if (counted.count !== 1) throw new OtpError(429, "TOO_MANY_ATTEMPTS", "Too many incorrect attempts. Request a new code.")
  const attemptsUsed = ch.attempts + 1
  const code = typeof input.code === "string" ? input.code.trim() : ""

  let valid = false
  if (!ch.suppressed && /^\d{4,8}$/.test(code)) {
    if (ch.provider === "mock" || ch.provider === "demo") {
      valid = Boolean(ch.codeHash) && safeEq(ch.codeHash as string, hashCode(ch.id, code))
    } else {
      try {
        valid = await msg91VerifyOtp(ch.phone, code)
      } catch (err) {
        // Provider down: do not burn the customer's attempt.
        await prisma.otpChallenge.updateMany({ where: { id: ch.id, attempts: { gt: 0 } }, data: { attempts: { decrement: 1 } } })
        console.error(`MSG91 verify failed (${err instanceof Msg91Error ? err.kind : "unavailable"})`)
        throw new OtpError(503, "SMS_UNAVAILABLE", "Verification is temporarily unavailable. Please try again shortly.")
      }
    }
  }

  if (!valid) {
    const remaining = Math.max(0, ch.maxAttempts - attemptsUsed)
    throw new OtpError(400, "INVALID_CODE", GENERIC_INVALID, { attemptsRemaining: remaining })
  }

  const cfg = otpConfig()
  const token = crypto.randomBytes(32).toString("base64url")
  const minutes = ch.purpose === "WALK_IN" ? cfg.walkInTokenMinutes : cfg.tokenMinutes
  const marked = await prisma.otpChallenge.updateMany({
    where: { id: ch.id, verifiedAt: null },
    data: { verifiedAt: new Date(), tokenHash: hashToken(token), tokenExpiresAt: new Date(Date.now() + minutes * 60_000) },
  })
  if (marked.count !== 1) throw new OtpError(400, "INVALID_CODE", GENERIC_INVALID) // concurrent replay
  return { verified: true as const, token, phone: ch.phone, purpose: ch.purpose, expiresInSeconds: minutes * 60 }
}

/**
 * Consume a verification token exactly once (call inside the business transaction).
 * Throws unless the token is unexpired, unconsumed and bound to this purpose, phone and actor.
 */
export async function consumeVerificationToken(tx: Tx, input: { token: unknown; purpose: OtpPurpose; phone: string; binding?: Binding }) {
  const token = typeof input.token === "string" ? input.token : ""
  if (!token) throw new OtpError(400, "VERIFICATION_REQUIRED", "Phone verification is required")
  const b = input.binding ?? {}
  const where: Prisma.OtpChallengeWhereInput = {
    tokenHash: hashToken(token),
    purpose: input.purpose,
    phone: input.phone,
    verifiedAt: { not: null },
    consumedAt: null,
    tokenExpiresAt: { gt: new Date() },
    ...(isProduction() || input.purpose === "LOGIN"
      ? { provider: { notIn: [...(isProduction() ? ["mock"] : []), ...(input.purpose === "LOGIN" ? ["demo"] : [])] } }
      : {}),
    ...(input.purpose === "WALK_IN" ? { employeeId: b.employeeId ?? "__none__", storeId: b.storeId ?? "__none__" } : {}),
    ...(input.purpose === "PHONE_CHANGE" ? { userId: b.userId ?? "__none__" } : {}),
  }
  const res = await tx.otpChallenge.updateMany({ where, data: { consumedAt: new Date() } })
  if (res.count !== 1) throw new OtpError(400, "VERIFICATION_REQUIRED", "Phone verification is missing, expired or already used")
}

export function otpErrorBody(err: OtpError) {
  return { error: err.message, code: err.code, ...err.extra }
}
