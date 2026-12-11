/**
 * Minimal, dependency-free invoice PDF (client + server safe).
 *
 * Produces a plain A4 PDF using the built-in Helvetica / Courier fonts so the bill can be shared as a file through
 * the Web Share API (`navigator.share({ files })`) — e.g. straight into a WhatsApp chat on a phone or tablet.
 * The standard PDF fonts have no "₹" glyph, so amounts are written as "Rs. 109.00".
 */
import { lineQuantityText, paidAndDue, type WalkInBill } from "@/lib/walk-in"

type Font = "F1" | "F2" | "F3" // Helvetica, Helvetica-Bold, Courier
interface Run { text: string; x: number; y: number; font: Font; size: number }

const PAGE_W = 595
const PAGE_H = 842
const MARGIN = 40
const COURIER_ADVANCE = 0.6 // em width of every Courier glyph

const rs = (n: number) => `Rs. ${Number(n || 0).toFixed(2)}`

/** PDF literal string: ASCII only, with (, ) and \ escaped. */
function pdfText(s: string): string {
  const ascii = s
    .replace(/₹\s?/g, "Rs. ")
    .replace(/[–—·]/g, "-")
    .replace(/…/g, "...")
    .replace(/[^\x20-\x7E]/g, "?")
  return ascii.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")
}

function fmtDate(value: string | Date | null | undefined, time?: string | null): string {
  if (!value) return ""
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ""
  const s = d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })
  return time ? `${s}, ${time}` : s
}

function layout(bill: WalkInBill): Run[][] {
  const pages: Run[][] = [[]]
  let y = PAGE_H - MARGIN
  const page = () => pages[pages.length - 1]
  const need = (h: number) => {
    if (y - h < MARGIN + 20) {
      pages.push([])
      y = PAGE_H - MARGIN
    }
  }
  const text = (t: string, x: number, font: Font = "F1", size = 10) => page().push({ text: t, x, y, font, size })
  /** Courier text right-aligned to `right`. */
  const right = (t: string, rightX: number, size = 10, font: Font = "F3") =>
    page().push({ text: t, x: rightX - t.length * COURIER_ADVANCE * size, y, font, size })

  text("WASHLAND", MARGIN, "F2", 20)
  right(`INVOICE #${bill.orderNumber}`, PAGE_W - MARGIN, 11, "F3")
  y -= 18
  text(bill.storeName || "Washland", MARGIN, "F1", 10)
  if (bill.storePhone) right(`Ph: ${bill.storePhone}`, PAGE_W - MARGIN, 9)
  y -= 26

  const meta: Array<[string, string]> = [
    ["Customer", `${bill.customerName}${bill.customerPhone ? `  (${bill.customerPhone})` : ""}`],
    ["Order date", fmtDate(bill.createdAt)],
  ]
  const pickup = fmtDate(bill.pickupDate, bill.pickupTime)
  const delivery = fmtDate(bill.deliveryDate, bill.deliveryTime)
  if (pickup) meta.push(["Pickup", pickup])
  if (delivery) meta.push(["Delivery", delivery])
  for (const [k, v] of meta) {
    text(k, MARGIN, "F2", 10)
    text(v, MARGIN + 80, "F1", 10)
    y -= 15
  }
  y -= 10

  // Items table (Courier so the numeric columns line up).
  const colQty = 360
  const colRate = 450
  const colAmt = PAGE_W - MARGIN
  const header = () => {
    text("Item", MARGIN, "F2", 10)
    text("Qty", colQty - 40, "F2", 10)
    text("Rate", colRate - 40, "F2", 10)
    text("Amount", colAmt - 45, "F2", 10)
    y -= 6
    page().push({ text: "-".repeat(95), x: MARGIN, y, font: "F3", size: 9 })
    y -= 14
  }
  header()
  bill.lines.forEach((l, i) => {
    need(30)
    if (page().length === 0) header()
    const name = `${i + 1}. ${l.name}`
    text(name.length > 48 ? `${name.slice(0, 47)}…` : name, MARGIN, "F1", 10)
    right(lineQuantityText(l), colQty)
    right(rs(l.unitPrice), colRate)
    right(rs(l.lineTotal), colAmt)
    const extra = [l.noOfClothes ? `${l.noOfClothes} clothes` : null, l.remark || null].filter(Boolean).join(" · ")
    if (extra) {
      y -= 12
      text(extra, MARGIN + 14, "F1", 8)
    }
    y -= 16
  })

  need(120)
  page().push({ text: "-".repeat(95), x: MARGIN, y: y + 8, font: "F3", size: 9 })
  const totals: Array<[string, string, Font]> = [["Subtotal", rs(bill.subtotal), "F3"]]
  if (bill.discount > 0) totals.push([bill.couponCode ? `Discount (${bill.couponCode})` : "Discount", `-${rs(bill.discount)}`, "F3"])
  if (bill.tax > 0) totals.push(["Tax", rs(bill.tax), "F3"])
  totals.push(["Grand total", rs(bill.total), "F3"])
  const { paid, due } = paidAndDue(bill)
  totals.push(["Paid", rs(paid), "F3"], ["Balance due", rs(due), "F3"])
  for (const [k, v, f] of totals) {
    y -= 4
    text(k, colRate - 110, k === "Grand total" || k === "Balance due" ? "F2" : "F1", 10)
    right(v, colAmt, 10, f)
    y -= 12
  }
  y -= 14
  text(`Payment: ${bill.paymentStatus}${bill.paymentMethod ? ` (${bill.paymentMethod})` : ""}  ·  Status: ${bill.status}`, MARGIN, "F1", 9)
  y -= 14
  if (bill.invoiceUrl && /^https?:\/\//.test(bill.invoiceUrl)) {
    text(`Online invoice: ${bill.invoiceUrl}`, MARGIN, "F1", 8)
    y -= 14
  }
  text("Thank you for choosing Washland!", MARGIN, "F2", 10)
  return pages
}

/** Serialise to PDF bytes (all ASCII, so string length == byte length). */
function serialise(pages: Run[][]): string {
  const objects: string[] = []
  const add = (body: string) => {
    objects.push(body)
    return objects.length
  }
  const catalogId = add("") // placeholder, filled below
  const pagesId = add("")
  const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
  const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>")
  const f3 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>")
  const pageIds: number[] = []
  pages.forEach((runs, i) => {
    const footer: Run = { text: `Page ${i + 1} of ${pages.length}`, x: PAGE_W - MARGIN - 60, y: MARGIN - 10, font: "F1", size: 8 }
    const stream = [...runs, footer]
      .map((r) => `BT /${r.font} ${r.size} Tf ${r.x.toFixed(2)} ${r.y.toFixed(2)} Td (${pdfText(r.text)}) Tj ET`)
      .join("\n")
    const contentId = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
    pageIds.push(
      add(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R /F3 ${f3} 0 R >> >> >>`
      )
    )
  })
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`

  let out = "%PDF-1.4\n"
  const offsets: number[] = []
  objects.forEach((body, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return out
}

export function buildInvoicePdf(bill: WalkInBill): Uint8Array<ArrayBuffer> {
  const pdf = serialise(layout(bill))
  const bytes = new Uint8Array(new ArrayBuffer(pdf.length))
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff
  return bytes
}

export function invoicePdfFileName(bill: Pick<WalkInBill, "orderNumber">): string {
  return `Washland-Invoice-${String(bill.orderNumber).replace(/[^A-Za-z0-9-]/g, "")}.pdf`
}
