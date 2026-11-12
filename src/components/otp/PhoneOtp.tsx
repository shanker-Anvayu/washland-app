"use client"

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

const box: React.CSSProperties = { marginTop: "0.5rem", padding: "0.75rem", border: "1px solid #e5e7eb", borderRadius: "0.5rem", background: "#f9fafb" }
const btn: React.CSSProperties = { padding: "0.5rem 0.9rem", borderRadius: "0.5rem", border: "none", background: "#1e40af", color: "#fff", fontWeight: 500, cursor: "pointer" }
const link: React.CSSProperties = { background: "none", border: "none", color: "#1e40af", cursor: "pointer", padding: 0, fontSize: "0.85rem" }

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
    return <div data-testid="otp-verified" style={{ marginTop: "0.4rem", color: "#047857", fontSize: "0.875rem", fontWeight: 500 }}>✓ Mobile number verified</div>
  }

  return (
    <div data-testid="otp-widget">
      {!challengeId ? (
        <div style={{ marginTop: "0.5rem", display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
          <button type="button" style={{ ...btn, opacity: busy || disabled || cooldown > 0 ? 0.6 : 1 }} disabled={busy || disabled || cooldown > 0 || !phone.trim()} onClick={send}>
            {busy ? "Sending…" : cooldown > 0 ? `Send code (${cooldown}s)` : sendLabel || "Send verification code"}
          </button>
          {error && <span role="alert" style={{ color: "#dc2626", fontSize: "0.85rem" }}>{error}</span>}
        </div>
      ) : (
        <div style={box}>
          {mode === "mock" && (
            <div data-testid="otp-mock-banner" style={{ marginBottom: "0.6rem", padding: "0.5rem 0.6rem", background: "#fef3c7", border: "1px solid #f59e0b", borderRadius: "0.4rem", fontSize: "0.8rem", color: "#92400e" }}>
              DEVELOPMENT MOCK SMS — no SMS was sent.{" "}
              {mockCode ? <>Code: <strong data-testid="otp-mock-code">{mockCode}</strong></> : "No code was issued for this number."}
            </div>
          )}
          {info && <div style={{ fontSize: "0.8rem", color: "#4b5563", marginBottom: "0.5rem" }}>{info}</div>}
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <input
              aria-label="Verification code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              placeholder="6-digit code"
              style={{ flex: "1 1 120px", padding: "0.6rem", border: "1px solid #d1d5db", borderRadius: "0.5rem" }}
            />
            <button type="button" style={{ ...btn, opacity: busy || code.length < 4 ? 0.6 : 1 }} disabled={busy || code.length < 4} onClick={verify}>
              {busy ? "Checking…" : "Verify"}
            </button>
          </div>
          {error && <div role="alert" style={{ color: "#dc2626", fontSize: "0.85rem", marginTop: "0.4rem" }}>{error}</div>}
          <div style={{ marginTop: "0.5rem" }}>
            <button type="button" style={{ ...link, opacity: cooldown > 0 ? 0.5 : 1 }} disabled={busy || cooldown > 0} onClick={resend}>
              {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
