"use client"

import Link from "next/link"
import { useEffect, useState, type CSSProperties, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import DashboardLayout from "@/components/DashboardLayout"
import { statusLabel, type OrderStatusValue } from "@/lib/orderStatus"

interface HistoryResponse {
  success: boolean
  found: boolean
  error?: string
  phone: string
  multipleAccounts?: boolean
  profile?: { id: string; name: string; email: string | null; phone: string; verified: boolean; walkInOnly: boolean; joinedAt: string; isActive: boolean }
  totals?: {
    orders: number
    cancelledOrders: number
    totalSpend: number
    paid: number
    advance: number
    outstanding: number
    firstOrderAt: string | null
    lastOrderAt: string | null
  }
  orders?: Array<{
    id: string
    orderNumber: string
    createdAt: string
    store: string
    status: string
    paymentStatus: string
    paymentMethod: string | null
    totalAmount: number
    items: Array<{ name: string; quantity: number; uom: string; measure: number; noOfClothes: number | null }>
  }>
}

const inr = (n: number) => `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
const dateOf = (v: string | null) => (v ? new Date(v).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—")

const card: CSSProperties = { background: "white", border: "1px solid #e5e7eb", borderRadius: 12, padding: "1rem" }

export default function CustomerHistoryPage() {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [userRole, setUserRole] = useState("")
  const [userEmail, setUserEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [data, setData] = useState<HistoryResponse | null>(null)

  useEffect(() => {
    const role = localStorage.getItem("userRole")
    if (role !== "SUPER_ADMIN" && role !== "washland") {
      router.push("/washland/login")
      return
    }
    setUserRole(role || "")
    setUserEmail(localStorage.getItem("userEmail") || "")
    setReady(true)
  }, [router])

  async function search(e?: FormEvent) {
    e?.preventDefault()
    setError("")
    setData(null)
    const digits = phone.replace(/\D/g, "")
    if (digits.length < 10) {
      setError("Enter the customer's 10-digit mobile number")
      return
    }
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/customers/history?phone=${encodeURIComponent(phone)}`)
      const json = (await res.json()) as HistoryResponse
      if (!res.ok || !json.success) throw new Error(json.error || "Search failed")
      setData(json)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed")
    } finally {
      setLoading(false)
    }
  }

  function handleSignOut() {
    localStorage.removeItem("userRole")
    localStorage.removeItem("userEmail")
    window.dispatchEvent(new CustomEvent("auth:session", { detail: null }))
    router.push("/")
  }

  if (!ready) return null

  return (
    <DashboardLayout userRole={userRole} userName="Washland Admin" userEmail={userEmail} onSignOut={handleSignOut}>
      <div style={{ maxWidth: 1200, margin: "0 auto", display: "grid", gap: "1rem" }}>
        <div>
          <h1 style={{ fontSize: "2rem", margin: 0, color: "#111827" }}>Customer History</h1>
          <p style={{ color: "#6b7280", margin: "0.25rem 0 0" }}>Search a customer by mobile number to see their profile, balances and every order across all stores.</p>
        </div>

        <form onSubmit={search} style={{ ...card, display: "flex", gap: "0.75rem", alignItems: "flex-end", flexWrap: "wrap" }}>
          <label style={{ display: "grid", gap: 4, fontSize: "0.85rem", fontWeight: 600, color: "#374151", flex: "1 1 260px" }}>
            Search Customer by Mobile Number
            <input
              type="tel"
              inputMode="tel"
              aria-label="Customer mobile number"
              placeholder="e.g. 98884 77748"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              style={{ padding: "0.6rem 0.75rem", border: "1px solid #d1d5db", borderRadius: 8, fontSize: "1rem" }}
            />
          </label>
          <button type="submit" disabled={loading} style={{ padding: "0.65rem 1.25rem", borderRadius: 8, border: "none", background: "#1e40af", color: "white", fontWeight: 600, cursor: "pointer" }}>
            {loading ? "Searching…" : "Search"}
          </button>
        </form>

        {error && <div role="alert" style={{ ...card, color: "#b91c1c", borderColor: "#fecaca", background: "#fef2f2" }}>{error}</div>}

        {data && !data.found && (
          <div data-testid="customer-not-found" style={{ ...card, color: "#475569" }}>No customer found with mobile number {data.phone}.</div>
        )}

        {data?.found && data.profile && data.totals && (
          <>
            <div data-testid="customer-profile" style={card}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: "1.35rem", color: "#111827" }}>{data.profile.name}</h2>
                  <div style={{ color: "#475569", marginTop: 2 }}>
                    +91 {data.profile.phone}
                    {data.profile.verified ? " · verified" : " · not verified"}
                    {data.profile.email ? ` · ${data.profile.email}` : data.profile.walkInOnly ? " · walk-in customer" : ""}
                  </div>
                  <div style={{ color: "#94a3b8", fontSize: "0.8rem", marginTop: 2 }}>Customer since {dateOf(data.profile.joinedAt)}{data.profile.isActive ? "" : " · inactive"}</div>
                </div>
              </div>
              {data.multipleAccounts && (
                <p style={{ margin: "0.75rem 0 0", color: "#92400e", fontSize: "0.85rem" }}>
                  More than one account uses this number; their orders are combined below.
                </p>
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "0.75rem" }}>
              <Stat label="Total orders" value={String(data.totals.orders)} />
              <Stat label="Total spend" value={inr(data.totals.totalSpend)} />
              <Stat label="Paid" value={inr(data.totals.paid)} />
              <Stat label="Advance balance" value={inr(data.totals.advance)} tone="#047857" />
              <Stat label="Outstanding" value={inr(data.totals.outstanding)} tone={data.totals.outstanding > 0 ? "#b91c1c" : undefined} />
              <Stat label="Last order" value={dateOf(data.totals.lastOrderAt)} />
            </div>

            <div style={{ ...card, padding: 0, overflow: "hidden" }}>
              <div style={{ padding: "0.9rem 1rem", fontWeight: 600, color: "#111827", borderBottom: "1px solid #e5e7eb" }}>
                Order history ({data.orders?.length ?? 0}) — latest first, all stores
              </div>
              {data.orders && data.orders.length > 0 ? (
                <div style={{ overflowX: "auto" }}>
                  <table data-testid="customer-orders" style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
                    <thead style={{ background: "#f8fafc" }}>
                      <tr>
                        {["Date", "Order", "Store", "Items", "Amount", "Payment", "Status", ""].map((h) => (
                          <th key={h} style={{ textAlign: "left", padding: "0.65rem", color: "#64748b", fontSize: "0.75rem", fontWeight: 600 }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.orders.map((o) => (
                        <tr key={o.id} style={{ borderTop: "1px solid #f1f5f9" }}>
                          <td style={td}>{dateOf(o.createdAt)}</td>
                          <td style={td}>#{o.orderNumber}</td>
                          <td style={td}>{o.store}</td>
                          <td style={td}>
                            {o.items.map((i, idx) => (
                              <div key={idx}>
                                {i.name} × {i.uom === "KG" ? `${i.measure} Kg` : i.quantity}
                                {i.noOfClothes ? ` (${i.noOfClothes} clothes)` : ""}
                              </div>
                            ))}
                          </td>
                          <td style={td}>{inr(o.totalAmount)}</td>
                          <td style={td}>{o.paymentStatus}{o.paymentMethod ? ` · ${o.paymentMethod}` : ""}</td>
                          <td style={td}>{statusLabel(o.status as OrderStatusValue)}</td>
                          <td style={td}><Link href={`/washland/orders/${o.id}`} style={{ color: "#2563eb" }}>View</Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div style={{ padding: "1.5rem", color: "#64748b" }}>This customer has no orders yet.</div>
              )}
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  )
}

const td: CSSProperties = { padding: "0.65rem", color: "#111827", verticalAlign: "top" }

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div style={card}>
      <div style={{ fontSize: "0.78rem", color: "#64748b" }}>{label}</div>
      <div style={{ fontSize: "1.35rem", fontWeight: 700, color: tone ?? "#111827" }}>{value}</div>
    </div>
  )
}
