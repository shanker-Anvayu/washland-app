/**
 * Thermal garment tag generation (client + server safe).
 *
 * One tag per garment, numbered across the WHOLE order (1/N … N/N, N = total pieces) so the counter can check
 * that every piece of an order is together:
 *  - KG lines  → one tag per "No Of Clothes" (a bag with no clothes count still gets 1 tag)
 *  - NOS lines → one tag per quantity
 *
 * Tag layout (7 lines):
 *   Adult (Wash&Fold)      <Segment> (<Category>)
 *   Wash and Fold 1/25     <Service/Category> <PieceIndex>/<TotalPieces>
 *   103840                 <OrderNumber>
 *   WASHLAND
 *   2 NAVEEN GOUD          <CustomerCode/Name>
 *   Wed 09 Dec 2026        <FormattedDate>
 *   ----------------
 */
import {
  TAG_CATEGORY_SHORT,
  normalizeUom,
  posCategoryLabel,
  posCategoryOf,
  segmentLabel,
  segmentOf,
} from "@/lib/pos-catalog"

export const TAG_SEPARATOR = "----------------"
export const MAX_TAGS_PER_ORDER = 2000
export const TAG_WIDTHS_MM = [58, 80] as const
export type TagWidthMm = (typeof TAG_WIDTHS_MM)[number]

export interface TagSourceLine {
  itemName: string
  category?: string | null
  posCategory?: string | null
  uom: string
  /** Billable quantity (Nos) — used for NOS lines. */
  quantity: number
  noOfClothes?: number | null
}

export interface GarmentTag {
  /** Line 1, e.g. "Mens (DryClean)" / "Adult (Wash&Fold)". */
  headerLine: string
  /** Line 2, e.g. "Wash and Fold 1/25" / "Shirt 3/12". */
  pieceLine: string
  orderNumber: string
  brand: "WASHLAND"
  /** Line 5, e.g. "2 NAVEEN GOUD" (customer code, when there is one, + name). */
  customerLine: string
  dateLabel: string // e.g. "Wed 09 Dec 2026"
  /** Kept for previews / search; not printed on its own line. */
  itemName: string
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "Wed 09 Dec 2026" in IST (the business timezone), independent of the viewer's locale. */
export function formatTagDate(input: string | Date): string {
  const d = new Date(input)
  if (Number.isNaN(d.getTime())) return ""
  const ist = new Date(d.getTime() + 5.5 * 3600_000)
  return `${DAYS[ist.getUTCDay()]} ${String(ist.getUTCDate()).padStart(2, "0")} ${MONTHS[ist.getUTCMonth()]} ${ist.getUTCFullYear()}`
}

/** How many tags a line produces. KG with no clothes count falls back to a single tag for the bag. */
export function tagCountForLine(line: Pick<TagSourceLine, "uom" | "quantity" | "noOfClothes">): number {
  if (normalizeUom(line.uom) === "KG") {
    const n = Math.floor(Number(line.noOfClothes ?? 0))
    return n > 0 ? n : 1
  }
  const q = Math.floor(Number(line.quantity ?? 0))
  return q > 0 ? q : 0
}

export function buildGarmentTags(
  order: { orderNumber: string; customerName: string; customerCode?: string | number | null; date: string | Date },
  lines: TagSourceLine[]
): GarmentTag[] {
  const dateLabel = formatTagDate(order.date)
  const name = (order.customerName || "").trim().toUpperCase()
  const code = order.customerCode != null && String(order.customerCode).trim() ? String(order.customerCode).trim() : ""
  const customerLine = code ? `${code} ${name}` : name

  const counts = lines.map(tagCountForLine)
  const total = Math.min(
    counts.reduce((a, b) => a + b, 0),
    MAX_TAGS_PER_ORDER
  )

  const tags: GarmentTag[] = []
  lines.forEach((line, li) => {
    const key = posCategoryOf({ name: line.itemName, category: line.category, posCategory: line.posCategory })
    const isKg = normalizeUom(line.uom) === "KG"
    const headerLine = `${segmentLabel(segmentOf({ category: line.category }))} (${TAG_CATEGORY_SHORT[key]})`
    // Kg lines are a bag of mixed clothes → the service name; piece lines name the garment.
    const pieceName = isKg ? posCategoryLabel(key) : line.itemName
    for (let i = 0; i < counts[li]; i++) {
      if (tags.length >= total) return
      tags.push({
        headerLine,
        pieceLine: `${pieceName} ${tags.length + 1}/${total}`,
        orderNumber: order.orderNumber,
        brand: "WASHLAND",
        customerLine,
        dateLabel,
        itemName: line.itemName,
      })
    }
  })
  return tags
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

/** One tag as plain text lines (exactly what is printed). */
export function tagLines(t: GarmentTag): string[] {
  return [t.headerLine, t.pieceLine, t.orderNumber, t.brand, t.customerLine, t.dateLabel, TAG_SEPARATOR]
}

export function normalizeTagWidth(value: unknown): TagWidthMm {
  return Number(value) === 80 ? 80 : 58
}

/**
 * Self-contained printable document for a thermal label printer (58 mm or 80 mm roll).
 * Tags flow continuously down one strip (no forced page break, so an A4 PDF export does not produce one
 * mostly-empty page per garment). Each tag ends with the separator line and is never split across a page
 * boundary (`break-inside: avoid`).
 */
export function tagsToHtml(tags: GarmentTag[], widthMm: number = 58): string {
  const w = normalizeTagWidth(widthMm)
  const font = w === 80 ? 14 : 12
  const body = tags
    .map(
      (t) =>
        `<div class="tag">${tagLines(t)
          .map((l, i) => `<div class="${i === 0 || i === 1 ? "strong" : i === 3 ? "brand" : "line"}">${esc(l)}</div>`)
          .join("")}</div>`
    )
    .join("")
  return `<!doctype html><html><head><meta charset="utf-8"><title>Garment tags</title><style>
@page { size: ${w}mm auto; margin: 2mm; }
html, body { width: ${w - 4}mm; }
body { margin: 0 auto; font-family: "Courier New", monospace; color: #000; background: #fff; }
.tag { break-inside: avoid; page-break-inside: avoid; text-align: center; padding: 1.5mm 0 0; font-size: ${font}px; line-height: 1.35; }
.strong { font-weight: 700; word-break: break-word; }
.brand { font-weight: 700; letter-spacing: 2px; }
.line { word-break: break-word; }
@media print { html, body { width: ${w - 4}mm; } }
</style></head><body>${body}</body></html>`
}

/** Print the tags through an isolated hidden iframe so none of the app chrome ends up on the label. */
export function printGarmentTags(tags: GarmentTag[], widthMm: number = 58): boolean {
  if (typeof document === "undefined" || tags.length === 0) return false
  const frame = document.createElement("iframe")
  frame.setAttribute("aria-hidden", "true")
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;"
  document.body.appendChild(frame)
  const doc = frame.contentDocument
  if (!doc) {
    frame.remove()
    return false
  }
  doc.open()
  doc.write(tagsToHtml(tags, widthMm))
  doc.close()
  const cleanup = () => window.setTimeout(() => frame.remove(), 1000)
  frame.contentWindow?.addEventListener("afterprint", cleanup)
  window.setTimeout(() => {
    frame.contentWindow?.focus()
    frame.contentWindow?.print()
    // Fallback cleanup for browsers that do not fire afterprint on iframes.
    window.setTimeout(() => frame.remove(), 60_000)
  }, 150)
  return true
}

/** Tag source lines from an admin order API payload (items include their `service`). */
export function tagSourceFromOrderItems(items: any[]): TagSourceLine[] {
  return (items ?? []).map((i) => ({
    itemName: i?.service?.name ?? "Item",
    category: i?.service?.category ?? null,
    posCategory: i?.service?.posCategory ?? null,
    uom: i?.uom ?? "NOS",
    quantity: Number(i?.quantity ?? 0),
    noOfClothes: i?.noOfClothes ?? null,
  }))
}
