"use client"

import { useCallback, useEffect, useState } from "react"

type Period = "daily" | "monthly" | "quarterly" | "custom"
type PayKey = "CASH" | "UPI" | "CARD" | "ONLINE_OTHER"

interface Report {
  period: Period
  offset: number
  label: string
  totals: { orders: number; revenue: number; collected: number; avgOrderValue: number }
  payment: Record<PayKey, { orders: number; revenue: number }>
  topServices: { name: string; quantity: number; revenue: number }[]
  trend: { label: string; orders: number; revenue: number }[]
}

const PERIODS: { key: Period; label: string }[] = [
  { key: "daily", label: "Daily" },
  { key: "monthly", label: "Monthly" },
  { key: "quarterly", label: "Quarterly" },
  { key: "custom", label: "Custom Range" },
]

/** Today's date as YYYY-MM-DD in IST (the business timezone), regardless of the browser's timezone. */
function todayIst() {
  return new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)
}

const PAY_META: { key: PayKey; label: string; hint: string; color: string }[] = [
  { key: "CASH", label: "Cash", hint: "Pay on delivery / counter", color: "#059669" },
  { key: "UPI", label: "UPI", hint: "Online via UPI", color: "#2563eb" },
  { key: "CARD", label: "Card", hint: "Online via credit / debit card", color: "#7c3aed" },
]

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`

const card: React.CSSProperties = {
  background: "white",
  border: "1px solid #e5e7eb",
  borderRadius: 12,
  boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
  padding: "1.25rem",
}

export default function PaymentReports({ compact = false }: { compact?: boolean }) {
  const [period, setPeriod] = useState<Period>("daily")
  const [offset, setOffset] = useState(0)
  const [fromDate, setFromDate] = useState(() => todayIst())
  const [toDate, setToDate] = useState(() => todayIst())
  const [report, setReport] = useState<Report | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const rangeError = period === "custom" ? (!fromDate || !toDate ? "Choose both From and To dates" : fromDate > toDate ? "The To date cannot be before the From date" : "") : ""

  const load = useCallback(async () => {
    if (rangeError) {
      setError(rangeError)
      setLoading(false)
      return
    }
    setLoading(true)
    setError("")
    try {
      const qs = period === "custom" ? `period=custom&from=${fromDate}&to=${toDate}` : `period=${period}&offset=${offset}`
      const res = await fetch(`/api/admin/orders/analytics/report?${qs}`)
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json?.error || "Failed to load report")
      setReport(json.report)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load report")
    } finally {
      setLoading(false)
    }
  }, [period, offset, fromDate, toDate, rangeError])

  useEffect(() => {
    void load()
  }, [load])

  const exportCsv = () => {
    if (!report) return
    const rows: (string | number)[][] = [
      ["Washland report", report.label, report.period === "custom" ? "custom range" : report.period],
      [],
      ["Orders", report.totals.orders],
      ["Revenue (INR)", Math.round(report.totals.revenue)],
      ["Collected (INR)", Math.round(report.totals.collected)],
      [],
      ["Payment mode", "Orders", "Revenue (INR)"],
      ...PAY_META.map((p) => [p.label, report.payment[p.key].orders, Math.round(report.payment[p.key].revenue)]),
      ["Online (other)", report.payment.ONLINE_OTHER.orders, Math.round(report.payment.ONLINE_OTHER.revenue)],
      [],
      ["Top service", "Quantity", "Revenue (INR)"],
      ...report.topServices.map((s) => [s.name, s.quantity, Math.round(s.revenue)]),
    ]
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }))
    const a = document.createElement("a")
    a.href = url
    a.download = `washland-${report.period}-report-${report.label.replace(/\s+/g, "-")}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const maxTrend = Math.max(1, ...(report?.trend.map((t) => t.revenue) ?? [0]))
  const totalPayOrders = report ? Object.values(report.payment).reduce((s, p) => s + p.orders, 0) : 0

  return (
    <section data-testid="payment-reports" className="payment-report" style={{ display: "grid", gap: "1rem" }}>
      <style>{`@media print { body * { visibility: hidden } .payment-report, .payment-report * { visibility: visible } .payment-report { position: absolute; left: 0; top: 0; width: 100% } .no-print { display: none !important } }`}</style>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "#111827", margin: 0 }}>Sales &amp; Payment Report</h2>
          <p style={{ color: "#6b7280", fontSize: "0.875rem", margin: "2px 0 0" }}>
            {report ? report.label : "Loading..."} · revenue excludes cancelled orders
          </p>
        </div>
        <div className="no-print" style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "center" }}>
          <div role="tablist" aria-label="Report period" style={{ display: "inline-flex", background: "#f1f5f9", borderRadius: 10, padding: 3 }}>
            {PERIODS.map((p) => (
              <button
                key={p.key}
                role="tab"
                aria-selected={period === p.key}
                onClick={() => {
                  setPeriod(p.key)
                  setOffset(0)
                }}
                style={{
                  padding: "0.4rem 0.9rem",
                  borderRadius: 8,
                  border: "none",
                  cursor: "pointer",
                  fontWeight: 600,
                  fontSize: "0.85rem",
                  background: period === p.key ? "#0284c7" : "transparent",
                  color: period === p.key ? "white" : "#475569",
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
          {period !== "custom" && (
            <>
              <button aria-label="Previous period" onClick={() => setOffset((o) => o - 1)} style={navBtn}>‹</button>
              <button aria-label="Next period" disabled={offset >= 0} onClick={() => setOffset((o) => Math.min(0, o + 1))} style={{ ...navBtn, opacity: offset >= 0 ? 0.4 : 1 }}>›</button>
            </>
          )}
          <button onClick={exportCsv} disabled={!report} style={actionBtn}>Export CSV</button>
          <button onClick={() => window.print()} style={actionBtn}>Print</button>
        </div>
      </div>

      {period === "custom" && (
        <div data-testid="custom-range" className="no-print" style={{ ...card, display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "flex-end" }}>
          <label style={{ display: "grid", gap: 4, fontSize: "0.8rem", fontWeight: 600, color: "#475569" }}>
            From Date
            <input type="date" aria-label="From Date" value={fromDate} max={toDate || undefined} onChange={(e) => setFromDate(e.target.value)} style={dateInput} />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: "0.8rem", fontWeight: 600, color: "#475569" }}>
            To Date
            <input type="date" aria-label="To Date" value={toDate} min={fromDate || undefined} onChange={(e) => setToDate(e.target.value)} style={dateInput} />
          </label>
          <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
            {[
              { label: "Today", days: 1 },
              { label: "Last 3 days", days: 3 },
              { label: "Last 7 days", days: 7 },
              { label: "Last 30 days", days: 30 },
            ].map((q) => (
              <button
                key={q.label}
                type="button"
                style={actionBtn}
                onClick={() => {
                  const end = todayIst()
                  setToDate(end)
                  setFromDate(new Date(Date.parse(end + "T00:00:00Z") - (q.days - 1) * 86400_000).toISOString().slice(0, 10))
                }}
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {error ? (
        <div style={{ ...card, color: "#b91c1c" }}>{error}</div>
      ) : loading && !report ? (
        <div style={{ ...card, color: "#6b7280" }}>Loading report...</div>
      ) : report ? (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "0.75rem" }}>
            <Stat label="Orders" value={String(report.totals.orders)} />
            <Stat label="Revenue" value={inr(report.totals.revenue)} />
            <Stat label="Collected (paid)" value={inr(report.totals.collected)} />
            <Stat label="Avg. order value" value={inr(report.totals.avgOrderValue)} />
          </div>

          <div data-testid="payment-breakdown" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "0.75rem" }}>
            {PAY_META.map((p) => (
              <div key={p.key} data-testid={`pay-${p.key.toLowerCase()}`} style={{ ...card, borderTop: `4px solid ${p.color}` }}>
                <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em" }}>{p.label}</div>
                <div style={{ fontSize: "1.75rem", fontWeight: 700, color: "#111827", marginTop: 4 }}>{inr(report.payment[p.key].revenue)}</div>
                <div style={{ color: "#475569", fontSize: "0.85rem" }}>
                  {report.payment[p.key].orders} order{report.payment[p.key].orders === 1 ? "" : "s"}
                  {totalPayOrders ? ` · ${Math.round((report.payment[p.key].orders / totalPayOrders) * 100)}%` : ""}
                </div>
                <div style={{ color: "#94a3b8", fontSize: "0.75rem", marginTop: 2 }}>{p.hint}</div>
              </div>
            ))}
          </div>

          <div style={card}>
            <h3 style={{ fontSize: "1rem", fontWeight: 600, margin: "0 0 0.75rem" }}>Payment mode breakdown</h3>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
                <thead>
                  <tr style={{ textAlign: "left", color: "#64748b", borderBottom: "1px solid #e5e7eb" }}>
                    <th style={th}>Mode</th>
                    <th style={{ ...th, textAlign: "right" }}>Orders</th>
                    <th style={{ ...th, textAlign: "right" }}>Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {PAY_META.map((p) => (
                    <tr key={p.key} style={{ borderBottom: "1px solid #f1f5f9" }}>
                      <td style={td}>{p.label}</td>
                      <td style={{ ...td, textAlign: "right" }}>{report.payment[p.key].orders}</td>
                      <td style={{ ...td, textAlign: "right" }}>{inr(report.payment[p.key].revenue)}</td>
                    </tr>
                  ))}
                  {report.payment.ONLINE_OTHER.orders > 0 && (
                    <tr style={{ borderBottom: "1px solid #f1f5f9" }}>
                      <td style={td}>Online (other methods)</td>
                      <td style={{ ...td, textAlign: "right" }}>{report.payment.ONLINE_OTHER.orders}</td>
                      <td style={{ ...td, textAlign: "right" }}>{inr(report.payment.ONLINE_OTHER.revenue)}</td>
                    </tr>
                  )}
                  <tr style={{ fontWeight: 700 }}>
                    <td style={td}>Total</td>
                    <td style={{ ...td, textAlign: "right" }}>{report.totals.orders}</td>
                    <td style={{ ...td, textAlign: "right" }}>{inr(report.totals.revenue)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p style={{ color: "#94a3b8", fontSize: "0.75rem", margin: "0.5rem 0 0" }}>
              UPI and Card appear once online payments are connected; until then every order is settled in cash on delivery.
            </p>
          </div>

          {!compact && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1rem" }}>
              <div style={card}>
                <h3 style={{ fontSize: "1rem", fontWeight: 600, margin: "0 0 0.75rem" }}>Revenue trend</h3>
                <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 180 }}>
                  {report.trend.map((t, i) => (
                    <div key={i} title={`${t.label}: ${inr(t.revenue)} · ${t.orders} orders`} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", height: "100%", justifyContent: "flex-end" }}>
                      <div style={{ width: "100%", background: "#0ea5e9", borderRadius: "4px 4px 0 0", height: `${(t.revenue / maxTrend) * 100}%`, minHeight: 3 }} />
                      <div style={{ fontSize: 10, color: "#64748b", marginTop: 4 }}>{t.label}</div>
                    </div>
                  ))}
                </div>
              </div>
              <div style={card}>
                <h3 style={{ fontSize: "1rem", fontWeight: 600, margin: "0 0 0.75rem" }}>Top services</h3>
                {report.topServices.length === 0 ? (
                  <p style={{ color: "#64748b", fontSize: "0.9rem" }}>No orders in this period.</p>
                ) : (
                  <ol style={{ margin: 0, paddingLeft: "1.1rem", display: "grid", gap: 6, fontSize: "0.9rem" }}>
                    {report.topServices.map((s) => (
                      <li key={s.name}>
                        <span style={{ fontWeight: 600 }}>{s.name}</span>
                        <span style={{ color: "#64748b" }}> — {s.quantity} × · {inr(s.revenue)}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          )}
        </>
      ) : null}
    </section>
  )
}

const navBtn: React.CSSProperties = { width: 34, height: 34, borderRadius: 8, border: "1px solid #d1d5db", background: "white", cursor: "pointer", fontSize: 18, lineHeight: 1 }
const actionBtn: React.CSSProperties = { padding: "0.45rem 0.9rem", borderRadius: 8, border: "1px solid #d1d5db", background: "white", cursor: "pointer", fontWeight: 600, fontSize: "0.85rem", color: "#334155" }
const dateInput: React.CSSProperties = { padding: "0.4rem 0.6rem", borderRadius: 8, border: "1px solid #d1d5db", fontSize: "0.9rem" }
const th: React.CSSProperties = { padding: "0.5rem 0.5rem", fontWeight: 600 }
const td: React.CSSProperties = { padding: "0.55rem 0.5rem", color: "#111827" }

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={card}>
      <div style={{ fontSize: "0.8rem", color: "#64748b" }}>{label}</div>
      <div style={{ fontSize: "1.6rem", fontWeight: 700, color: "#111827" }}>{value}</div>
    </div>
  )
}
