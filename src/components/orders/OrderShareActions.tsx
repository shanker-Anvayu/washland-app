"use client"

import { useState, type CSSProperties } from "react"
import { buildWalkInBillMessage, buildWaMeUrl, sanitizeWaPhone, type WalkInBill } from "@/lib/walk-in"
import { buildGarmentTags, printGarmentTags, tagsToHtml, type GarmentTag, type TagSourceLine } from "@/lib/garment-tags"

interface Props {
  bill: WalkInBill
  /** Pre-built tags (walk-in response). When omitted they are built from `tagLines`. */
  tags?: GarmentTag[]
  tagSource?: TagSourceLine[]
  /** Result of the automatic server-side dispatch, when known. */
  delivery?: { status: string; mode: string; detail?: string } | null
}

const btn: CSSProperties = { padding: "0.6rem 1rem", borderRadius: 8, border: "1px solid #d1d5db", background: "white", cursor: "pointer", fontWeight: 600, fontSize: "0.9rem", color: "#374151" }
const green: CSSProperties = { ...btn, background: "#16a34a", border: "1px solid #16a34a", color: "white" }

const DELIVERY_TEXT: Record<string, string> = {
  sent: "Bill was sent to the customer on WhatsApp automatically.",
  dry_run: "Automatic WhatsApp sending is in test (dry-run) mode — nothing was delivered. Use “Share Bill on WhatsApp” below.",
  failed: "Automatic WhatsApp sending failed. Use “Share Bill on WhatsApp” below to send it manually.",
  skipped: "Automatic WhatsApp sending was skipped. Use “Share Bill on WhatsApp” below.",
}

/** "Share Bill on WhatsApp" (wa.me) + "Copy Bill" + "Print Garment Tags" for any order. */
export default function OrderShareActions({ bill, tags, tagSource, delivery }: Props) {
  const [note, setNote] = useState<{ tone: "ok" | "warn"; text: string } | null>(null)
  const message = buildWalkInBillMessage(bill)
  const phoneOk = Boolean(sanitizeWaPhone(bill.customerPhone))
  const tagList = tags ?? (tagSource ? buildGarmentTags({ orderNumber: bill.orderNumber, customerName: bill.customerName, date: bill.createdAt }, tagSource) : [])

  function share() {
    if (!phoneOk) {
      setNote({ tone: "warn", text: "This customer has no valid mobile number — copy the bill and send it manually." })
      return
    }
    const win = window.open(buildWaMeUrl(bill.customerPhone, message), "_blank", "noopener,noreferrer")
    setNote(
      win === null
        ? { tone: "warn", text: "Your browser blocked the WhatsApp window. Allow pop-ups, or use Copy Bill." }
        : { tone: "ok", text: "WhatsApp opened with the bill. Press Send in WhatsApp to deliver it." }
    )
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message)
      setNote({ tone: "ok", text: "Bill copied to the clipboard." })
      return
    } catch {
      // Store tablets often open the app over plain http (LAN) where the async Clipboard API is unavailable.
    }
    try {
      const area = document.createElement("textarea")
      area.value = message
      area.setAttribute("readonly", "")
      area.style.cssText = "position:fixed;top:0;left:0;opacity:0"
      document.body.appendChild(area)
      area.select()
      const ok = document.execCommand("copy")
      area.remove()
      if (ok) {
        setNote({ tone: "ok", text: "Bill copied to the clipboard." })
        return
      }
    } catch {}
    setNote({ tone: "warn", text: "Copy failed — use “Share Bill on WhatsApp” or select the text from the message preview." })
  }

  function print() {
    if (!printGarmentTags(tagList)) setNote({ tone: "warn", text: "No tags to print for this order." })
  }

  return (
    <div data-testid="order-share-actions" style={{ display: "grid", gap: "0.75rem" }}>
      {delivery && (
        <div data-testid="whatsapp-delivery" style={{ padding: "0.6rem 0.8rem", borderRadius: 8, fontSize: "0.85rem", background: delivery.status === "sent" ? "#ecfdf5" : "#fffbeb", color: delivery.status === "sent" ? "#065f46" : "#92400e" }}>
          {DELIVERY_TEXT[delivery.status] ?? delivery.detail}
        </div>
      )}
      <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
        <button type="button" style={green} onClick={share}>Share Bill on WhatsApp</button>
        <button type="button" style={btn} onClick={copy}>Copy Bill</button>
        <button type="button" style={btn} onClick={print} disabled={tagList.length === 0} title={tagList.length ? `${tagList.length} tag(s)` : "No tags"}>
          Print Garment Tags{tagList.length ? ` (${tagList.length})` : ""}
        </button>
      </div>
      {note && (
        <div role="status" style={{ fontSize: "0.85rem", color: note.tone === "ok" ? "#065f46" : "#92400e" }}>{note.text}</div>
      )}
      {tagList.length > 0 && (
        <details>
          <summary style={{ cursor: "pointer", fontSize: "0.85rem", color: "#475569" }}>Preview tags ({tagList.length})</summary>
          <iframe title="Garment tag preview" srcDoc={tagsToHtml(tagList.slice(0, 4))} style={{ width: 220, height: 320, border: "1px dashed #cbd5e1", marginTop: 8, background: "white" }} />
        </details>
      )}
    </div>
  )
}
