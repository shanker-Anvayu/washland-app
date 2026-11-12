"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import CouponAdminShell, { couponStyles as s, describeCoupon, statusColors } from "@/components/coupons/CouponAdminShell"
import CouponForm, { couponToForm } from "@/components/coupons/CouponForm"
import { useToast } from "@/components/ToastProvider"

type Redemption = {
  id: string
  channel: "ONLINE" | "WALK_IN"
  status: "ACTIVE" | "RELEASED"
  discountAmount: number
  createdAt: string
  releasedAt: string | null
  customer: { id: string; name: string; phone: string | null } | null
  order: { id: string; orderNumber: string; status: string; subtotal: number; total: number } | null
}

export default function CouponDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const toast = useToast()
  const [coupon, setCoupon] = useState<any>(null)
  const [redemptions, setRedemptions] = useState<Redemption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [formKey, setFormKey] = useState(0)

  const load = useCallback(async () => {
    setError("")
    try {
      const res = await fetch(`/api/admin/coupons/${id}`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error || "Failed to load coupon")
      setCoupon(data.coupon)
      setRedemptions(data.redemptions || [])
      setFormKey((k) => k + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load coupon")
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    load()
  }, [load])

  async function toggleActive() {
    setBusy(true)
    try {
      const res = await fetch(`/api/admin/coupons/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive: !coupon.isActive }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(Object.values(data.fields || {})[0] as string || data.error || "Failed")
      toast.success("Coupon updated", `${coupon.code} ${data.coupon.isActive ? "activated" : "deactivated"}.`)
      await load()
    } catch (e) {
      toast.error("Update failed", e instanceof Error ? e.message : "Failed")
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    const used = coupon.totalRedemptions > 0
    const msg = used
      ? `Delete ${coupon.code}? It has redemption history, so it will be archived (deactivated and hidden) rather than permanently removed.`
      : `Permanently delete ${coupon.code}? This cannot be undone.`
    if (!window.confirm(msg)) return
    setBusy(true)
    try {
      const res = await fetch(`/api/admin/coupons/${id}`, { method: "DELETE" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Failed to delete")
      toast.success("Coupon deleted", data.mode === "soft" ? `${coupon.code} archived.` : `${coupon.code} removed.`)
      router.push("/washland/coupons")
    } catch (e) {
      toast.error("Delete failed", e instanceof Error ? e.message : "Failed")
      setBusy(false)
    }
  }

  const fmt = (d: string | null) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—")

  return (
    <CouponAdminShell>
      <Link href="/washland/coupons" style={{ color: "#1e40af", fontSize: "0.9rem" }}>
        ← All coupons
      </Link>
      {loading ? (
        <p style={{ color: "#6b7280" }}>Loading…</p>
      ) : error ? (
        <p role="alert" style={{ color: "#b91c1c" }}>{error}</p>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem", margin: "0.5rem 0 1.5rem" }}>
            <div>
              <h1 style={{ margin: 0, fontSize: "2rem", color: "#111827", fontFamily: "monospace" }}>{coupon.code}</h1>
              <p style={{ margin: "0.35rem 0 0", color: "#6b7280" }}>
                {describeCoupon(coupon)} ·{" "}
                <span style={{ background: (statusColors[coupon.status] ?? statusColors.INACTIVE).bg, color: (statusColors[coupon.status] ?? statusColors.INACTIVE).fg, padding: "0.15rem 0.55rem", borderRadius: 999, fontSize: "0.75rem", fontWeight: 600 }}>
                  {coupon.status}
                </span>
              </p>
            </div>
            {!coupon.deletedAt && (
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button type="button" disabled={busy} onClick={toggleActive} style={s.secondaryBtn}>
                  {coupon.isActive ? "Deactivate" : "Activate"}
                </button>
                <button type="button" disabled={busy} onClick={remove} style={s.dangerBtn}>
                  Delete
                </button>
              </div>
            )}
          </div>

          <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", marginBottom: "1.5rem" }}>
            {[
              ["Used (active)", `${coupon.usedCount}${coupon.totalLimit ? ` / ${coupon.totalLimit}` : ""}`],
              ["All redemptions", String(coupon.totalRedemptions)],
              ["Per customer", coupon.perCustomerLimit ? String(coupon.perCustomerLimit) : "Unlimited"],
              ["Channels", [coupon.allowOnline && "Online", coupon.allowWalkIn && "Walk-in"].filter(Boolean).join(", ")],
            ].map(([k, val]) => (
              <div key={k} style={s.card}>
                <p style={{ margin: 0, color: "#6b7280", fontSize: "0.8rem" }}>{k}</p>
                <p style={{ margin: "0.25rem 0 0", fontSize: "1.25rem", fontWeight: 700, color: "#111827" }}>{val}</p>
              </div>
            ))}
          </div>

          {!coupon.deletedAt && (
            <>
              <h2 style={{ fontSize: "1.25rem", color: "#111827" }}>Edit coupon</h2>
              <CouponForm
                key={formKey}
                initial={couponToForm(coupon)}
                submitLabel="Save Changes"
                codeLocked={coupon.totalRedemptions > 0}
                onSubmit={async (payload) => {
                  const body: Record<string, unknown> = { ...payload }
                  if (coupon.totalRedemptions > 0) delete body.code
                  const res = await fetch(`/api/admin/coupons/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
                  const data = await res.json().catch(() => ({}))
                  if (!res.ok) return { ok: false, fields: data.fields, error: data.error }
                  toast.success("Coupon saved", data.changed ? "Changes saved." : "No changes to save.")
                  await load()
                  return { ok: true }
                }}
              />
            </>
          )}

          <h2 style={{ fontSize: "1.25rem", color: "#111827", marginTop: "2rem" }}>Redemption history</h2>
          <div style={{ ...s.card, padding: 0, overflowX: "auto" }}>
            {redemptions.length === 0 ? (
              <p style={{ padding: "1.25rem", margin: 0, color: "#6b7280" }}>Not used yet.</p>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                <thead>
                  <tr style={{ textAlign: "left", color: "#6b7280", background: "#f9fafb" }}>
                    {["Date", "Order", "Customer", "Channel", "Discount", "Status"].map((h) => (
                      <th key={h} style={{ padding: "0.65rem 1rem", borderBottom: "1px solid #e5e7eb" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {redemptions.map((r) => (
                    <tr key={r.id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                      <td style={{ padding: "0.65rem 1rem", whiteSpace: "nowrap" }}>{fmt(r.createdAt)}</td>
                      <td style={{ padding: "0.65rem 1rem" }}>
                        {r.order ? (
                          <Link href={`/washland/orders/${r.order.id}`} style={{ color: "#1e40af" }}>
                            {r.order.orderNumber}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td style={{ padding: "0.65rem 1rem" }}>{r.customer ? `${r.customer.name}${r.customer.phone ? ` (${r.customer.phone})` : ""}` : "—"}</td>
                      <td style={{ padding: "0.65rem 1rem" }}>{r.channel === "WALK_IN" ? "Walk-in" : "Online"}</td>
                      <td style={{ padding: "0.65rem 1rem" }}>₹{r.discountAmount.toFixed(2)}</td>
                      <td style={{ padding: "0.65rem 1rem" }}>
                        {r.status === "ACTIVE" ? "Used" : `Released ${fmt(r.releasedAt)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </CouponAdminShell>
  )
}
