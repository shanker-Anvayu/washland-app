import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { verifyInvoiceToken, invoicePath } from "@/lib/invoice-link"
import { billFromOrderJson, formatINR, lineQuantityText, paidAndDue } from "@/lib/walk-in"
import InvoiceActions from "./InvoiceActions"

export const dynamic = "force-dynamic"

// Shared bills must never be indexed.
export const metadata: Metadata = {
  title: "Washland invoice",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
}

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string | string[] }> }

function fmtDate(value: Date | string | null | undefined, time?: string | null) {
  if (!value) return null
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return null
  const s = d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })
  return time ? `${s}, ${time}` : s
}

/** Show only the last 4 digits: the link may be forwarded. */
function maskedPhone(phone: string | null | undefined) {
  const d = (phone ?? "").replace(/\D/g, "")
  return d.length >= 4 ? `xxxxxx${d.slice(-4)}` : null
}

function Unavailable() {
  return (
    <main style={{ maxWidth: 560, margin: "8rem auto 4rem", padding: "0 1rem", textAlign: "center", color: "#334155" }}>
      <h1 style={{ fontSize: "1.4rem", color: "#0f172a" }}>Invoice not available</h1>
      <p>This invoice link is invalid or has expired. Please ask the Washland store to share it again.</p>
    </main>
  )
}

/**
 * GET /invoice/<orderId>?t=<signed token>
 * Public, read-only bill for the customer (shared from the store via WhatsApp). The HMAC token is required.
 */
export default async function InvoicePage({ params, searchParams }: Props) {
  const { id } = await params
  const sp = await searchParams
  const token = Array.isArray(sp.t) ? sp.t[0] : sp.t
  if (!verifyInvoiceToken(id, token)) return <Unavailable />

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      user: { select: { firstName: true, lastName: true, phone: true } },
      store: { select: { name: true, phone: true, address: true, city: true, state: true, zipCode: true } },
      items: { include: { service: { select: { name: true, category: true, posCategory: true } } } },
      couponRedemption: { select: { codeSnapshot: true } },
    },
  })
  if (!order) return <Unavailable />

  const bill = billFromOrderJson({
    ...JSON.parse(JSON.stringify(order)),
    invoiceUrl: invoicePath(order.id),
  })
  // The public page never exposes the full mobile number.
  const shareBill = { ...bill, customerPhone: null }
  const { paid, due } = paidAndDue(bill)
  const pickup = fmtDate(order.pickupDate, order.pickupTime)
  const delivery = fmtDate(order.deliveryDate, order.deliveryTime)
  const phone = maskedPhone(order.user.phone)

  const cell = { padding: "0.55rem 0.4rem", borderBottom: "1px solid #eef2f7", fontSize: "0.92rem" } as const
  const num = { ...cell, textAlign: "right" as const, whiteSpace: "nowrap" as const, fontVariantNumeric: "tabular-nums" as const }

  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "6.5rem 1rem 3rem" }}>
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #invoice-sheet, #invoice-sheet * { visibility: visible !important; }
          #invoice-sheet { position: absolute; left: 0; top: 0; width: 100%; box-shadow: none !important; border: 0 !important; }
          .no-print { display: none !important; }
        }
      `}</style>

      <article id="invoice-sheet" style={{ background: "white", border: "1px solid #e2e8f0", borderRadius: 12, padding: "1.75rem", boxShadow: "0 1px 3px rgba(15,23,42,0.06)" }}>
        <header style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap", alignItems: "flex-start", borderBottom: "2px solid #0f172a", paddingBottom: "1rem" }}>
          <div>
            <div style={{ fontSize: "1.6rem", fontWeight: 800, letterSpacing: "0.08em", color: "#0f172a" }}>WASHLAND</div>
            <div style={{ color: "#475569", fontSize: "0.88rem", marginTop: 4 }}>{order.store.name}</div>
            <div style={{ color: "#64748b", fontSize: "0.8rem" }}>
              {[order.store.address, order.store.city, order.store.state, order.store.zipCode].filter(Boolean).join(", ")}
            </div>
            {order.store.phone && <div style={{ color: "#64748b", fontSize: "0.8rem" }}>Ph: {order.store.phone}</div>}
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.08em", color: "#64748b" }}>Invoice</div>
            <div style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "1.2rem", fontWeight: 700, color: "#0f172a" }}>#{order.orderNumber}</div>
            <div style={{ color: "#475569", fontSize: "0.85rem" }}>{fmtDate(order.createdAt)}</div>
          </div>
        </header>

        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "0.75rem 1.5rem", padding: "1rem 0", fontSize: "0.9rem", color: "#334155" }}>
          <div>
            <div style={{ fontSize: "0.72rem", textTransform: "uppercase", letterSpacing: "0.06em", color: "#64748b" }}>Customer</div>
            <div style={{ fontWeight: 600, color: "#0f172a" }}>{bill.customerName}</div>
            {phone && <div>{phone}</div>}
          </div>
          {(pickup || delivery) && (
            <div>
              <div style={{ fontSize: "0.72rem", textTransform: "uppercase", letterSpacing: "0.06em", color: "#64748b" }}>Schedule</div>
              {pickup && <div>Pickup: {pickup}</div>}
              {delivery && <div>Delivery: {delivery}</div>}
            </div>
          )}
        </section>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 420 }}>
            <thead>
              <tr style={{ textAlign: "left", color: "#64748b", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                <th style={{ ...cell, fontSize: "0.75rem" }}>Item</th>
                <th style={{ ...num, fontSize: "0.75rem" }}>Qty / Kg</th>
                <th style={{ ...num, fontSize: "0.75rem" }}>Rate</th>
                <th style={{ ...num, fontSize: "0.75rem" }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {bill.lines.map((l, i) => (
                <tr key={i}>
                  <td style={cell}>
                    {l.name}
                    {(l.noOfClothes || l.remark) && (
                      <span style={{ display: "block", color: "#64748b", fontSize: "0.78rem" }}>
                        {[l.noOfClothes ? `${l.noOfClothes} clothes` : null, l.remark].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </td>
                  <td style={num}>{lineQuantityText(l)}</td>
                  <td style={num}>{formatINR(l.unitPrice)}</td>
                  <td style={num}>{formatINR(l.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl style={{ marginLeft: "auto", maxWidth: 300, marginTop: "1rem", display: "grid", gridTemplateColumns: "1fr auto", gap: "0.35rem 1rem", fontSize: "0.92rem", fontVariantNumeric: "tabular-nums" }}>
          <dt>Subtotal</dt><dd style={{ margin: 0, textAlign: "right" }}>{formatINR(bill.subtotal)}</dd>
          {bill.discount > 0 && (<><dt>Discount{bill.couponCode ? ` (${bill.couponCode})` : ""}</dt><dd style={{ margin: 0, textAlign: "right" }}>-{formatINR(bill.discount)}</dd></>)}
          {bill.tax > 0 && (<><dt>Tax</dt><dd style={{ margin: 0, textAlign: "right" }}>{formatINR(bill.tax)}</dd></>)}
          <dt style={{ fontWeight: 700, borderTop: "1px solid #cbd5e1", paddingTop: 6 }}>Grand total</dt>
          <dd style={{ margin: 0, textAlign: "right", fontWeight: 700, borderTop: "1px solid #cbd5e1", paddingTop: 6 }}>{formatINR(bill.total)}</dd>
          <dt>Paid</dt><dd style={{ margin: 0, textAlign: "right", color: "#047857" }}>{formatINR(paid)}</dd>
          <dt style={{ fontWeight: 700 }}>Balance due</dt><dd style={{ margin: 0, textAlign: "right", fontWeight: 700, color: due > 0 ? "#b91c1c" : "#0f172a" }}>{formatINR(due)}</dd>
        </dl>

        <p style={{ marginTop: "1.25rem", color: "#64748b", fontSize: "0.8rem" }}>
          Payment: {bill.paymentStatus}{bill.paymentMethod ? ` (${bill.paymentMethod})` : ""} · Order status: {bill.status}
        </p>
        <p style={{ margin: 0, color: "#0f172a", fontWeight: 600 }}>Thank you for choosing Washland!</p>
      </article>

      <div className="no-print" style={{ marginTop: "1.25rem" }}>
        <InvoiceActions bill={shareBill} />
      </div>
    </main>
  )
}
