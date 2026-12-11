"use client"

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react"
import PhoneOtp, { type OtpVerified } from "@/components/otp/PhoneOtp"
import { normalizeIndianMobile } from "@/lib/walk-in"

export interface CustomerAddress {
  id: string
  title: string
  street: string
  city: string
  state: string
  zipCode: string
  isDefault: boolean
}

export interface CreatedCustomer {
  id: string
  name: string
  phone: string
  email?: string | null
  verified: boolean
  advance: number
  outstanding: number
  addresses: CustomerAddress[]
}

interface Props {
  open: boolean
  storeId: string
  /** Prefill for the address (the store's own city / state / PIN). */
  defaults?: { city?: string | null; state?: string | null; zipCode?: string | null }
  onClose: () => void
  onCreated: (customer: CreatedCustomer, addressId: string) => void
}

const label: CSSProperties = { display: "block", fontSize: "0.75rem", fontWeight: 600, color: "#475569", marginBottom: "0.25rem", textTransform: "uppercase", letterSpacing: "0.03em" }
const input: CSSProperties = { width: "100%", padding: "0.55rem 0.7rem", border: "1px solid #d1d5db", borderRadius: "0.5rem", fontSize: "1rem", boxSizing: "border-box" }
const primary: CSSProperties = { backgroundColor: "#1e40af", color: "white", border: "none", borderRadius: "0.5rem", padding: "0.7rem 1.25rem", fontWeight: 600, cursor: "pointer", fontSize: "0.95rem" }
const secondary: CSSProperties = { backgroundColor: "white", color: "#374151", border: "1px solid #d1d5db", borderRadius: "0.5rem", padding: "0.7rem 1.1rem", fontWeight: 500, cursor: "pointer", fontSize: "0.95rem" }

/**
 * Compact "new customer" dialog for the Create New Order screen. The mobile number is verified with the existing
 * WALK_IN OTP flow, then POST /api/admin/customers creates the customer + address and the parent selects both.
 */
export default function NewCustomerModal({ open, storeId, defaults, onClose, onCreated }: Props) {
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [email, setEmail] = useState("")
  const [street, setStreet] = useState("")
  const [city, setCity] = useState("")
  const [state, setState] = useState("")
  const [zipCode, setZipCode] = useState("")
  const [otp, setOtp] = useState<OtpVerified | null>(null)
  const [alreadyVerified, setAlreadyVerified] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const firstField = useRef<HTMLInputElement>(null)

  // Fresh form (with the store's city / state / PIN) every time the dialog opens — only on opening, so late-arriving
  // store details never wipe what staff already typed.
  const defaultsRef = useRef(defaults)
  defaultsRef.current = defaults
  useEffect(() => {
    if (!open) return
    const d = defaultsRef.current
    setName(""); setPhone(""); setEmail(""); setStreet("")
    setCity(d?.city ?? ""); setState(d?.state ?? ""); setZipCode(d?.zipCode ?? "")
    setOtp(null); setAlreadyVerified(null); setError(""); setSaving(false)
    const t = window.setTimeout(() => firstField.current?.focus(), 30)
    return () => window.clearTimeout(t)
  }, [open])

  // Esc closes; lock page scroll (html + body) while open.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose()
    }
    window.addEventListener("keydown", onKey)
    const html = document.documentElement.style.overflow
    const body = document.body.style.overflow
    document.documentElement.style.overflow = "hidden"
    document.body.style.overflow = "hidden"
    return () => {
      window.removeEventListener("keydown", onKey)
      document.documentElement.style.overflow = html
      document.body.style.overflow = body
    }
  }, [open, saving, onClose])

  // A different number invalidates an earlier "already verified" answer.
  useEffect(() => {
    setAlreadyVerified(null)
  }, [phone])

  if (!open) return null

  const local = normalizeIndianMobile(phone)
  const nameOk = name.trim().length >= 2
  const emailOk = !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())
  const addressOk = street.trim().length >= 3 && city.trim() !== "" && state.trim() !== "" && /^\d{6}$/.test(zipCode.trim())
  const phoneProven = Boolean(local && (alreadyVerified !== null || (otp && otp.phone === `+91${local}`)))
  const canSave = nameOk && Boolean(local) && emailOk && addressOk && phoneProven && !saving

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!canSave) return
    setSaving(true)
    setError("")
    try {
      const res = await fetch("/api/admin/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId,
          name: name.trim(),
          phone: local,
          email: email.trim() || undefined,
          address: { street: street.trim(), city: city.trim(), state: state.trim(), zipCode: zipCode.trim() },
          ...(otp && alreadyVerified === null ? { otpToken: otp.token } : {}),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) {
        if (data?.code === "VERIFICATION_REQUIRED") setOtp(null)
        throw new Error(data?.error || `Could not create the customer (${res.status})`)
      }
      onCreated(data.customer as CreatedCustomer, String(data.addressId))
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the customer")
      setSaving(false)
    }
  }

  const phoneInvalid = phone !== "" && !local

  return (
    <div
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose()
      }}
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(15, 23, 42, 0.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem" }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-customer-title"
        data-testid="pos-create-customer"
        onSubmit={submit}
        style={{ background: "white", borderRadius: "0.9rem", width: "100%", maxWidth: "34rem", maxHeight: "calc(100dvh - 2rem)", overflowY: "auto", padding: "1.25rem", boxShadow: "0 24px 48px rgba(15,23,42,0.25)", display: "grid", gap: "0.85rem" }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 id="new-customer-title" style={{ margin: 0, fontSize: "1.15rem", color: "#0f172a" }}>New customer</h2>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" style={{ border: "none", background: "none", fontSize: "1.3rem", cursor: "pointer", color: "#64748b", lineHeight: 1 }}>
            ✕
          </button>
        </div>

        <div>
          <label htmlFor="nc-name" style={label}>Name *</label>
          <input id="nc-name" ref={firstField} value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="off" style={input} />
        </div>

        <div>
          <label htmlFor="nc-phone" style={label}>Mobile / WhatsApp *</label>
          <input
            id="nc-phone"
            type="tel"
            inputMode="tel"
            placeholder="10-digit mobile number"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="off"
            aria-invalid={phoneInvalid}
            style={{ ...input, border: `1px solid ${phoneInvalid ? "#dc2626" : "#d1d5db"}` }}
          />
          {phoneInvalid && <p style={{ color: "#b91c1c", fontSize: "0.8rem", margin: "0.25rem 0 0" }}>Enter a valid 10-digit Indian mobile number.</p>}
        </div>

        {local && storeId && (
          alreadyVerified !== null ? (
            <p data-testid="nc-existing" style={{ margin: 0, padding: "0.5rem 0.75rem", borderRadius: "0.5rem", background: "#ecfdf5", color: "#065f46", fontSize: "0.85rem" }}>
              This number already belongs to a verified customer{alreadyVerified ? ` (${alreadyVerified})` : ""}. Saving adds this address to their account and selects them.
            </p>
          ) : (
            <PhoneOtp
              phone={phone}
              purpose="WALK_IN"
              storeId={storeId}
              verified={otp && otp.phone === `+91${local}` ? otp : null}
              onVerified={setOtp}
              onAlreadyVerified={(n) => setAlreadyVerified(n)}
              disabled={!nameOk}
              sendLabel={nameOk ? "Verify mobile (send OTP)" : "Enter name, then verify mobile"}
            />
          )
        )}

        <div>
          <label htmlFor="nc-email" style={label}>Email (optional)</label>
          <input id="nc-email" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="off" aria-invalid={!emailOk} style={{ ...input, border: `1px solid ${emailOk ? "#d1d5db" : "#dc2626"}` }} />
        </div>

        <fieldset style={{ border: "1px solid #e2e8f0", borderRadius: "0.6rem", padding: "0.75rem", margin: 0, display: "grid", gap: "0.6rem" }}>
          <legend style={{ ...label, padding: "0 0.3rem", marginBottom: 0 }}>Address *</legend>
          <div>
            <label htmlFor="nc-street" style={label}>House / street / area</label>
            <input id="nc-street" value={street} onChange={(e) => setStreet(e.target.value)} maxLength={200} autoComplete="off" style={input} />
          </div>
          <div style={{ display: "grid", gap: "0.6rem", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))" }}>
            <div>
              <label htmlFor="nc-city" style={label}>City</label>
              <input id="nc-city" value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} style={input} />
            </div>
            <div>
              <label htmlFor="nc-state" style={label}>State</label>
              <input id="nc-state" value={state} onChange={(e) => setState(e.target.value)} maxLength={80} style={input} />
            </div>
            <div>
              <label htmlFor="nc-zip" style={label}>PIN code</label>
              <input id="nc-zip" inputMode="numeric" value={zipCode} onChange={(e) => setZipCode(e.target.value.replace(/[^\d]/g, "").slice(0, 6))} style={input} />
            </div>
          </div>
        </fieldset>

        {error && (
          <p role="alert" style={{ margin: 0, padding: "0.6rem 0.75rem", borderRadius: "0.5rem", background: "#fef2f2", color: "#991b1b", fontSize: "0.88rem" }}>{error}</p>
        )}
        {!phoneProven && local && (
          <p style={{ margin: 0, fontSize: "0.8rem", color: "#92400e" }}>Verify the mobile number with the OTP to save this customer.</p>
        )}

        <div style={{ display: "flex", gap: "0.6rem", justifyContent: "flex-end", flexWrap: "wrap" }}>
          <button type="button" style={secondary} onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" data-testid="pos-save-customer" style={{ ...primary, opacity: canSave ? 1 : 0.5, cursor: canSave ? "pointer" : "not-allowed" }} disabled={!canSave}>
            {saving ? "Saving…" : "Save & select customer"}
          </button>
        </div>
      </form>
    </div>
  )
}
