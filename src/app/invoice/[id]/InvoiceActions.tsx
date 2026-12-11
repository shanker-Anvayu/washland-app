"use client"

import OrderShareActions from "@/components/orders/OrderShareActions"
import type { WalkInBill } from "@/lib/walk-in"

/** Print + share controls under the public invoice. Sharing lets the customer pick any WhatsApp chat. */
export default function InvoiceActions({ bill }: { bill: WalkInBill }) {
  return (
    <div style={{ display: "grid", gap: "0.75rem" }}>
      <div>
        <button
          type="button"
          onClick={() => window.print()}
          style={{ padding: "0.6rem 1rem", borderRadius: 8, border: "1px solid #0f172a", background: "#0f172a", color: "white", cursor: "pointer", fontWeight: 600, fontSize: "0.9rem" }}
        >
          Print invoice
        </button>
      </div>
      <OrderShareActions bill={bill} showTags={false} anyRecipient />
    </div>
  )
}
