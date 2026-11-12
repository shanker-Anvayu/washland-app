"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import CouponAdminShell, { couponStyles as s, describeCoupon, statusColors } from "@/components/coupons/CouponAdminShell"

type Coupon = {
  id: string
  code: string
  description: string | null
  discountType: "PERCENTAGE" | "FIXED"
  value: number
  maxDiscount: number | null
  minOrderValue: number | null
  startsAt: string | null
  expiresAt: string | null
  totalLimit: number | null
  perCustomerLimit: number | null
  allowOnline: boolean
  allowWalkIn: boolean
  status: string
  usedCount: number
}

const FILTERS = ["all", "active", "scheduled", "inactive", "expired"] as const

export default function CouponsPage() {
  const [coupons, setCoupons] = useState<Coupon[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [status, setStatus] = useState<(typeof FILTERS)[number]>("all")
  const [search, setSearch] = useState("")

  useEffect(() => {
    let cancelled = false
    const t = setTimeout(async () => {
      setLoading(true)
      setError("")
      try {
        const res = await fetch(`/api/admin/coupons?status=${status}&search=${encodeURIComponent(search)}`)
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data?.error || "Failed to load coupons")
        if (!cancelled) setCoupons(data.coupons || [])
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load coupons")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [status, search])

  const fmt = (d: string | null) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—")

  return (
    <CouponAdminShell>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem", marginBottom: "1.5rem" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "2rem", color: "#111827" }}>Coupons</h1>
          <p style={{ marginTop: "0.35rem", color: "#6b7280" }}>Global coupons for online checkout and walk-in orders. Only Super Admins can manage them.</p>
        </div>
        <Link href="/washland/coupons/new" style={{ ...s.primaryBtn, textDecoration: "none" }}>
          + New Coupon
        </Link>
      </div>

      <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", marginBottom: "1rem" }}>
        <input type="search" aria-label="Search coupons by code" placeholder="Search code…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ ...s.input, maxWidth: 260 }} />
        <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value as (typeof FILTERS)[number])} style={{ ...s.input, maxWidth: 180 }}>
          {FILTERS.map((f) => (
            <option key={f} value={f}>
              {f[0].toUpperCase() + f.slice(1)}
            </option>
          ))}
        </select>
      </div>

      <div style={{ ...s.card, padding: 0, overflowX: "auto" }}>
        {loading ? (
          <p style={{ padding: "1.5rem", color: "#6b7280", margin: 0 }}>Loading coupons…</p>
        ) : error ? (
          <p role="alert" style={{ padding: "1.5rem", color: "#b91c1c", margin: 0 }}>{error}</p>
        ) : coupons.length === 0 ? (
          <p style={{ padding: "1.5rem", color: "#6b7280", margin: 0 }}>No coupons found.</p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
            <thead>
              <tr style={{ textAlign: "left", color: "#6b7280", background: "#f9fafb" }}>
                {["Code", "Discount", "Channels", "Validity", "Usage", "Status", ""].map((h) => (
                  <th key={h} style={{ padding: "0.75rem 1rem", fontWeight: 600, borderBottom: "1px solid #e5e7eb" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {coupons.map((c) => {
                const col = statusColors[c.status] ?? statusColors.INACTIVE
                return (
                  <tr key={c.id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                    <td style={{ padding: "0.75rem 1rem", fontWeight: 600, color: "#111827", fontFamily: "monospace" }}>{c.code}</td>
                    <td style={{ padding: "0.75rem 1rem" }}>{describeCoupon(c)}</td>
                    <td style={{ padding: "0.75rem 1rem" }}>{[c.allowOnline && "Online", c.allowWalkIn && "Walk-in"].filter(Boolean).join(", ")}</td>
                    <td style={{ padding: "0.75rem 1rem", whiteSpace: "nowrap" }}>
                      {fmt(c.startsAt)} → {fmt(c.expiresAt)}
                    </td>
                    <td style={{ padding: "0.75rem 1rem", whiteSpace: "nowrap" }}>
                      {c.usedCount}
                      {c.totalLimit ? ` / ${c.totalLimit}` : ""}
                      {c.perCustomerLimit ? <span style={{ color: "#6b7280" }}> · {c.perCustomerLimit}/customer</span> : null}
                    </td>
                    <td style={{ padding: "0.75rem 1rem" }}>
                      <span style={{ background: col.bg, color: col.fg, padding: "0.2rem 0.6rem", borderRadius: 999, fontSize: "0.75rem", fontWeight: 600 }}>{c.status}</span>
                    </td>
                    <td style={{ padding: "0.75rem 1rem", textAlign: "right" }}>
                      <Link href={`/washland/coupons/${c.id}`} style={{ color: "#1e40af", fontWeight: 500 }}>
                        Manage
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </CouponAdminShell>
  )
}
