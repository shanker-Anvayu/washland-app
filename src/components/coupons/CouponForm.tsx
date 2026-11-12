"use client"

import { useState, type FormEvent } from "react"
import { couponStyles as s } from "./CouponAdminShell"

export interface CouponFormValues {
  code: string
  description: string
  discountType: "PERCENTAGE" | "FIXED"
  value: string
  maxDiscount: string
  minOrderValue: string
  startsAt: string // datetime-local (browser local time, IST for HQ users)
  expiresAt: string
  totalLimit: string
  perCustomerLimit: string
  allowOnline: boolean
  allowWalkIn: boolean
  isActive: boolean
}

export const emptyCouponForm: CouponFormValues = {
  code: "",
  description: "",
  discountType: "PERCENTAGE",
  value: "",
  maxDiscount: "",
  minOrderValue: "",
  startsAt: "",
  expiresAt: "",
  totalLimit: "",
  perCustomerLimit: "",
  allowOnline: true,
  allowWalkIn: true,
  isActive: true,
}

/** ISO string -> value for <input type="datetime-local"> in the browser's local time. */
export function toLocalInput(iso: string | null | undefined) {
  if (!iso) return ""
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function couponToForm(c: any): CouponFormValues {
  const str = (v: unknown) => (v === null || v === undefined ? "" : String(v))
  return {
    code: c.code,
    description: c.description ?? "",
    discountType: c.discountType,
    value: str(c.value),
    maxDiscount: str(c.maxDiscount),
    minOrderValue: str(c.minOrderValue),
    startsAt: toLocalInput(c.startsAt),
    expiresAt: toLocalInput(c.expiresAt),
    totalLimit: str(c.totalLimit),
    perCustomerLimit: str(c.perCustomerLimit),
    allowOnline: c.allowOnline,
    allowWalkIn: c.allowWalkIn,
    isActive: c.isActive,
  }
}

/** Form values -> API payload. The server re-validates everything. */
function toPayload(v: CouponFormValues) {
  const num = (x: string) => (x.trim() === "" ? null : Number(x))
  const date = (x: string) => (x ? new Date(x).toISOString() : null)
  return {
    code: v.code.trim().toUpperCase(),
    description: v.description.trim() || null,
    discountType: v.discountType,
    value: num(v.value),
    maxDiscount: v.discountType === "PERCENTAGE" ? num(v.maxDiscount) : null,
    minOrderValue: num(v.minOrderValue),
    startsAt: date(v.startsAt),
    expiresAt: date(v.expiresAt),
    totalLimit: num(v.totalLimit),
    perCustomerLimit: num(v.perCustomerLimit),
    allowOnline: v.allowOnline,
    allowWalkIn: v.allowWalkIn,
    isActive: v.isActive,
  }
}

export default function CouponForm({
  initial,
  submitLabel,
  codeLocked,
  onSubmit,
}: {
  initial: CouponFormValues
  submitLabel: string
  codeLocked?: boolean
  onSubmit: (payload: ReturnType<typeof toPayload>) => Promise<{ ok: boolean; fields?: Record<string, string>; error?: string }>
}) {
  const [v, setV] = useState<CouponFormValues>(initial)
  const [fields, setFields] = useState<Record<string, string>>({})
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof CouponFormValues>(k: K, val: CouponFormValues[K]) => setV((p) => ({ ...p, [k]: val }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError("")
    setFields({})
    try {
      const res = await onSubmit(toPayload(v))
      if (!res.ok) {
        setFields(res.fields ?? {})
        setError(res.error ?? "Please fix the highlighted fields.")
      }
    } finally {
      setSaving(false)
    }
  }

  const field = (name: keyof CouponFormValues, label: string, input: React.ReactNode, hint?: string) => (
    <div>
      <label htmlFor={`coupon-${name}`} style={s.label}>
        {label}
      </label>
      {input}
      {hint && !fields[name] && <p style={{ color: "#6b7280", fontSize: "0.78rem", margin: "0.25rem 0 0" }}>{hint}</p>}
      {fields[name] && <p role="alert" style={s.error}>{fields[name]}</p>}
    </div>
  )
  const text = (name: keyof CouponFormValues, props: Record<string, unknown> = {}) => (
    <input
      id={`coupon-${name}`}
      value={v[name] as string}
      onChange={(e) => set(name, e.target.value as never)}
      style={{ ...s.input, borderColor: fields[name] ? "#dc2626" : "#d1d5db" }}
      {...props}
    />
  )
  const check = (name: "allowOnline" | "allowWalkIn" | "isActive", label: string) => (
    <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.9rem", color: "#374151", cursor: "pointer" }}>
      <input type="checkbox" checked={v[name]} onChange={(e) => set(name, e.target.checked)} />
      {label}
    </label>
  )

  return (
    <form onSubmit={submit} style={{ ...s.card, display: "grid", gap: "1.25rem" }}>
      <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
        {field("code", "Coupon code *", text("code", { placeholder: "e.g. FESTIVE20", disabled: codeLocked, style: { ...s.input, textTransform: "uppercase" } }), codeLocked ? "Code cannot change after the coupon has been used." : "3–30 letters, numbers or hyphens.")}
        {field(
          "discountType",
          "Discount type *",
          <select id="coupon-discountType" value={v.discountType} onChange={(e) => set("discountType", e.target.value as "PERCENTAGE" | "FIXED")} style={s.input}>
            <option value="PERCENTAGE">Percentage (%)</option>
            <option value="FIXED">Fixed amount (₹)</option>
          </select>
        )}
        {field("value", v.discountType === "PERCENTAGE" ? "Percentage off *" : "Amount off (₹) *", text("value", { type: "number", min: 0, step: "0.01", inputMode: "decimal" }))}
        {v.discountType === "PERCENTAGE" && field("maxDiscount", "Maximum discount (₹)", text("maxDiscount", { type: "number", min: 0, step: "0.01" }), "Optional cap.")}
        {field("minOrderValue", "Minimum order value (₹)", text("minOrderValue", { type: "number", min: 0, step: "0.01" }), "Optional, checked against the order subtotal.")}
        {field("startsAt", "Starts", text("startsAt", { type: "datetime-local" }), "Optional (your local time).")}
        {field("expiresAt", "Expires", text("expiresAt", { type: "datetime-local" }), "Optional (your local time).")}
        {field("totalLimit", "Total redemption limit", text("totalLimit", { type: "number", min: 1, step: 1 }), "Optional. Across online + walk-in.")}
        {field("perCustomerLimit", "Per-customer limit", text("perCustomerLimit", { type: "number", min: 1, step: 1 }), "Optional. Across online + walk-in.")}
      </div>
      {field("description", "Description (internal)", <textarea id="coupon-description" value={v.description} onChange={(e) => set("description", e.target.value)} maxLength={500} rows={2} style={s.input} />)}
      <div style={{ display: "flex", gap: "1.5rem", flexWrap: "wrap" }}>
        {check("allowOnline", "Valid for online orders")}
        {check("allowWalkIn", "Valid for walk-in orders")}
        {check("isActive", "Active")}
      </div>
      {fields.allowOnline && <p role="alert" style={s.error}>{fields.allowOnline}</p>}
      {error && (
        <div role="alert" style={{ background: "#fef2f2", color: "#991b1b", padding: "0.7rem 1rem", borderRadius: "0.5rem", fontSize: "0.9rem" }}>
          {error}
        </div>
      )}
      <div>
        <button type="submit" disabled={saving} style={{ ...s.primaryBtn, opacity: saving ? 0.6 : 1 }}>
          {saving ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  )
}
