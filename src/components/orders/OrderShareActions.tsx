"use client"

import { useEffect, useMemo, useState, type CSSProperties } from "react"
import { buildWalkInBillMessage, buildWaMeUrl, sanitizeWaPhone, type WalkInBill } from "@/lib/walk-in"
import {
  TAG_WIDTHS_MM,
  buildGarmentTags,
  normalizeTagWidth,
  printGarmentTags,
  tagsToHtml,
  type GarmentTag,
  type TagSourceLine,
  type TagWidthMm,
} from "@/lib/garment-tags"
import { buildInvoicePdf, invoicePdfFileName } from "@/lib/invoice-pdf"

interface Props {
  bill: WalkInBill
  /** Pre-built tags (walk-in response). When omitted they are built from `tagSource`. */
  tags?: GarmentTag[]
  tagSource?: TagSourceLine[]
  /** Result of the automatic server-side dispatch, when known. */
  delivery?: { status: string; mode: string; detail?: string } | null
  /** Hide the garment-tag controls (e.g. on the customer-facing invoice page). */
  showTags?: boolean
  /** Public invoice page: open WhatsApp without a fixed recipient (the viewer picks the chat). */
  anyRecipient?: boolean
}

const btn: CSSProperties = { padding: "0.6rem 1rem", borderRadius: 8, border: "1px solid #d1d5db", background: "white", cursor: "pointer", fontWeight: 600, fontSize: "0.9rem", color: "#374151", textDecoration: "none", display: "inline-flex", alignItems: "center" }
const green: CSSProperties = { ...btn, background: "#16a34a", border: "1px solid #16a34a", color: "white" }

const DELIVERY_TEXT: Record<string, string> = {
  sent: "Bill was sent to the customer on WhatsApp automatically.",
  dry_run: "Automatic WhatsApp sending is in test (dry-run) mode — nothing was delivered. Use “Share on WhatsApp” below.",
  failed: "Automatic WhatsApp sending failed. Use “Share on WhatsApp” below to send it manually.",
  skipped: "Automatic WhatsApp sending was skipped. Use “Share on WhatsApp” below.",
}

const TAG_WIDTH_KEY = "pos:tagWidthMm"

/** "Share on WhatsApp" (wa.me) + PDF share/download + "Copy Bill" + "Print Garment Tags" for any order. */
export default function OrderShareActions({ bill, tags, tagSource, delivery, showTags = true, anyRecipient = false }: Props) {
  const [note, setNote] = useState<{ tone: "ok" | "warn"; text: string } | null>(null)
  const [origin, setOrigin] = useState("")
  const [canShareFiles, setCanShareFiles] = useState(false)
  const [tagWidth, setTagWidth] = useState<TagWidthMm>(58)

  useEffect(() => {
    setOrigin(window.location.origin)
    try {
      const probe = new File([new Uint8Array(1)], "probe.pdf", { type: "application/pdf" })
      setCanShareFiles(typeof navigator.canShare === "function" && navigator.canShare({ files: [probe] }))
    } catch {
      setCanShareFiles(false)
    }
    try {
      setTagWidth(normalizeTagWidth(localStorage.getItem(TAG_WIDTH_KEY)))
    } catch {}
  }, [])

  // Relative invoice paths become absolute once we know the origin, so the WhatsApp text carries a working link.
  const fullBill = useMemo<WalkInBill>(() => {
    const url = bill.invoiceUrl
    if (!url || /^https?:\/\//.test(url) || !origin) return bill
    return { ...bill, invoiceUrl: `${origin}${url.startsWith("/") ? "" : "/"}${url}` }
  }, [bill, origin])

  const message = buildWalkInBillMessage(fullBill)
  const phoneOk = Boolean(sanitizeWaPhone(bill.customerPhone))
  const tagList = useMemo(
    () => tags ?? (tagSource ? buildGarmentTags({ orderNumber: bill.orderNumber, customerName: bill.customerName, date: bill.createdAt }, tagSource) : []),
    [tags, tagSource, bill.orderNumber, bill.customerName, bill.createdAt]
  )

  function share() {
    if (!phoneOk && anyRecipient) {
      const win = window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer")
      if (win === null) setNote({ tone: "warn", text: "Your browser blocked the WhatsApp window. Allow pop-ups, or use Copy Bill." })
      return
    }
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

  function pdfFile(): File {
    const bytes = buildInvoicePdf(fullBill)
    return new File([bytes], invoicePdfFileName(bill), { type: "application/pdf" })
  }

  async function sharePdf() {
    try {
      const file = pdfFile()
      await navigator.share({ files: [file], title: `Washland invoice ${bill.orderNumber}`, text: `Washland invoice ${bill.orderNumber}` })
      setNote({ tone: "ok", text: "Invoice PDF shared." })
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return
      setNote({ tone: "warn", text: "This device could not share the PDF. Use Download PDF, then attach it in WhatsApp." })
    }
  }

  function downloadPdf() {
    const file = pdfFile()
    const url = URL.createObjectURL(file)
    const a = document.createElement("a")
    a.href = url
    a.download = file.name
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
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
    setNote({ tone: "warn", text: "Copy failed — use “Share on WhatsApp” or select the text from the message preview." })
  }

  function changeWidth(value: string) {
    const w = normalizeTagWidth(value)
    setTagWidth(w)
    try {
      localStorage.setItem(TAG_WIDTH_KEY, String(w))
    } catch {}
  }

  function print() {
    if (!printGarmentTags(tagList, tagWidth)) setNote({ tone: "warn", text: "No tags to print for this order." })
  }

  return (
    <div data-testid="order-share-actions" style={{ display: "grid", gap: "0.75rem" }}>
      {delivery && (
        <div data-testid="whatsapp-delivery" style={{ padding: "0.6rem 0.8rem", borderRadius: 8, fontSize: "0.85rem", background: delivery.status === "sent" ? "#ecfdf5" : "#fffbeb", color: delivery.status === "sent" ? "#065f46" : "#92400e" }}>
          {DELIVERY_TEXT[delivery.status] ?? delivery.detail}
        </div>
      )}
      <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
        <button type="button" data-testid="share-whatsapp" style={green} onClick={share}>Share on WhatsApp</button>
        {canShareFiles && (
          <button type="button" data-testid="share-pdf" style={btn} onClick={sharePdf}>Share PDF</button>
        )}
        <button type="button" style={btn} onClick={downloadPdf}>Download PDF</button>
        <button type="button" style={btn} onClick={copy}>Copy Bill</button>
        {fullBill.invoiceUrl && !anyRecipient && (
          <a href={fullBill.invoiceUrl} target="_blank" rel="noopener noreferrer" style={btn}>Open Invoice</a>
        )}
      </div>
      {showTags && (
        <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" data-testid="print-garment-tags" style={btn} onClick={print} disabled={tagList.length === 0} title={tagList.length ? `${tagList.length} tag(s)` : "No tags"}>
            Print Garment Tags{tagList.length ? ` (${tagList.length})` : ""}
          </button>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem", fontSize: "0.85rem", color: "#475569" }}>
            Roll
            <select aria-label="Thermal roll width" value={tagWidth} onChange={(e) => changeWidth(e.target.value)} style={{ padding: "0.4rem 0.5rem", borderRadius: 6, border: "1px solid #d1d5db", background: "white" }}>
              {TAG_WIDTHS_MM.map((w) => (
                <option key={w} value={w}>{w} mm</option>
              ))}
            </select>
          </label>
        </div>
      )}
      {note && (
        <div role="status" style={{ fontSize: "0.85rem", color: note.tone === "ok" ? "#065f46" : "#92400e" }}>{note.text}</div>
      )}
      {showTags && tagList.length > 0 && (
        <details>
          <summary style={{ cursor: "pointer", fontSize: "0.85rem", color: "#475569" }}>Preview tags ({tagList.length})</summary>
          <iframe title="Garment tag preview" srcDoc={tagsToHtml(tagList.slice(0, 4), tagWidth)} style={{ width: tagWidth === 80 ? 300 : 220, height: 360, border: "1px dashed #cbd5e1", marginTop: 8, background: "white" }} />
        </details>
      )}
    </div>
  )
}
