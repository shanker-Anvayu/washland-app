"use client"

import { Button, cn } from "@/components/ui"
import { fieldBase, fieldTone } from "@/components/ui/Input"
import { useEffect, useState } from "react"

export type OtpPurpose = "SIGNUP" | "LOGIN" | "PHONE_CHANGE" | "WALK_IN"

export interface OtpVerified {
  token: string
  phone: string // E.164 as verified by the server
}

interface Props {
  phone: string
  purpose: OtpPurpose
  storeId?: string
  verified: OtpVerified | null
  onVerified: (v: OtpVerified | null) => void
  /** WALK_IN only: server said this number already belongs to a verified customer (no OTP needed). */
  onAlreadyVerified?: (customerName: string) => void
  disabled?: boolean
  sendLabel?: string
}


/**
 * Send → enter code → verify. The code is checked on the server; on success the server returns a
 * one-time token which the parent submits with its form. Changing the phone invalidates it.
 */
export default function PhoneOtp({ phone, purpose, storeId, verified, onVerified, onAlreadyVerified, disabled, sendLabel }: Props) {
  const [challengeId, setChallengeId] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState("")
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [info, setInfo] = useState("")
  const [mockCode, setMockCode] = useState<string | null>(null)
  const [mode, setMode] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)

  // Phone edited after sending/verifying → start over.
  useEffect(() => {
    if (sentTo && phone !== sentTo) {
      setChallengeId(null); setCode(""); setMockCode(null); setInfo(""); setError("")
      if (verified) onVerified(null)
    }
  }, [phone, sentTo, verified, onVerified])

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const post = async (url: string, body: unknown) => {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    const data = await res.json().catch(() => ({}))
    return { ok: res.ok, data }
  }

  const send = async () => {
    setBusy(true); setError(""); setInfo("")
    try {
      const { ok, data } = await post("/api/otp/send", { phone, purpose, storeId })
      if (!ok) {
        setError(data.error || "Could not send code")
        if (data.retryAfterSeconds) setCooldown(Number(data.retryAfterSeconds))
        return
      }
      setSentTo(phone)
      if (data.alreadyVerified) {
        onAlreadyVerified?.(data.customerName || "")
        return
      }
      setChallengeId(data.challengeId); setMode(data.mode); setMockCode(data.devCode ?? null)
      setCooldown(Number(data.resendAfterSeconds) || 0)
      setInfo("If this number can receive a code, it has been sent by SMS.")
    } catch {
      setError("Network error. Please try again.")
    } finally {
      setBusy(false)
    }
  }

  const resend = async () => {
    if (!challengeId) return
    setBusy(true); setError("")
    try {
      const { ok, data } = await post("/api/otp/resend", { challengeId, storeId })
      if (!ok) {
        setError(data.error || "Could not resend code")
        if (data.retryAfterSeconds) setCooldown(Number(data.retryAfterSeconds))
        return
      }
      setMockCode(data.devCode ?? null)
      setCooldown(Number(data.resendAfterSeconds) || 0)
      setInfo("A new code has been sent.")
    } finally {
      setBusy(false)
    }
  }

  const verify = async () => {
    if (!challengeId) return
    setBusy(true); setError("")
    try {
      const { ok, data } = await post("/api/otp/verify", { challengeId, code, storeId })
      if (!ok) {
        setError(data.error || "Invalid or expired verification code")
        if (data.code === "TOO_MANY_ATTEMPTS" || data.code === "EXPIRED") { setChallengeId(null); setMockCode(null) }
        return
      }
      onVerified({ token: data.token, phone: data.phone })
      setChallengeId(null); setMockCode(null); setInfo("")
    } finally {
      setBusy(false)
    }
  }

  if (verified) {
    return <div data-testid="otp-verified" className="mt-2 text-sm font-medium text-emerald-700">✓ Mobile number verified</div>
  }

  return (
    <div data-testid="otp-widget">
      {!challengeId ? (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Button size="sm" disabled={busy || disabled || cooldown > 0 || !phone.trim()} onClick={send}>
            {busy ? "Sending…" : cooldown > 0 ? `Send code (${cooldown}s)` : sendLabel || "Send verification code"}
          </Button>
          {error && <span role="alert" className="text-sm text-danger">{error}</span>}
        </div>
      ) : (
        <div className="mt-2 rounded-lg border border-border bg-background p-3">
          {mode === "demo" && (
            <div data-testid="otp-demo-note" className="mb-2.5 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-2 text-xs text-sky-800">
              Demo mode: SMS verification isn&apos;t live yet, so no text message is sent. Enter code <strong>123456</strong> to continue.
            </div>
          )}
          {mode === "mock" && (
            <div data-testid="otp-mock-banner" className="mb-2.5 rounded-md border border-amber-500 bg-amber-100 px-2.5 py-2 text-xs text-amber-800">
              DEVELOPMENT MOCK SMS — no SMS was sent.{" "}
              {mockCode ? <>Code: <strong data-testid="otp-mock-code">{mockCode}</strong></> : "No code was issued for this number."}
            </div>
          )}
          {info && <div className="mb-2 text-xs text-slate-600">{info}</div>}
          <div className="flex flex-wrap gap-2">
            <input
              aria-label="Verification code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              placeholder="6-digit code"
              className={cn(fieldBase, fieldTone(), "h-10 min-w-30 flex-1")}
            />
            <Button disabled={busy || code.length < 4} onClick={verify}>
              {busy ? "Checking…" : "Verify"}
            </Button>
          </div>
          {error && <div role="alert" className="mt-1.5 text-sm text-danger">{error}</div>}
          <div className="mt-2">
            <button
              type="button"
              className="cursor-pointer rounded text-sm text-primary hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
              disabled={busy || cooldown > 0}
              onClick={resend}
            >
              {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
