/**
 * Thermal garment tag generation (client + server safe).
 *
 * One tag per garment:
 *  - KG lines  → "No Of Clothes" tags, numbered 1/N … N/N  (N = clothes count)
 *  - NOS lines → quantity tags,          numbered 1/N … N/N  (N = quantity)
 */
import { posCategoryLabel, posCategoryOf, normalizeUom } from "@/lib/pos-catalog"

export const TAG_SEPARATOR = "------------"
export const MAX_TAGS_PER_ORDER = 2000

export interface TagSourceLine {
  itemName: string
  /** Service category label shown on the tag, e.g. "Wash and Fold". Derived when omitted. */
  categoryLabel?: string
  category?: string | null
  posCategory?: string | null
  uom: string
  /** Billable quantity (Nos) — used for NOS lines. */
  quantity: number
  noOfClothes?: number | null
}

export interface GarmentTag {
  itemName: string
  categoryLine: string // e.g. "Wash and Fold 1/25"
  orderNumber: string
  brand: "WASHLAND"
  customerName: string
  dateLabel: string // e.g. "Wed 09 Dec 2026"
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
  order: { orderNumber: string; customerName: string; date: string | Date },
  lines: TagSourceLine[]
): GarmentTag[] {
  const dateLabel = formatTagDate(order.date)
  const customerName = (order.customerName || "").trim().toUpperCase()
  const tags: GarmentTag[] = []
  for (const line of lines) {
    const total = tagCountForLine(line)
    const category =
      line.categoryLabel ||
      posCategoryLabel(posCategoryOf({ name: line.itemName, category: line.category, posCategory: line.posCategory }))
    for (let i = 1; i <= total; i++) {
      if (tags.length >= MAX_TAGS_PER_ORDER) return tags
      tags.push({
        itemName: line.itemName,
        categoryLine: `${category} ${i}/${total}`,
        orderNumber: order.orderNumber,
        brand: "WASHLAND",
        customerName,
        dateLabel,
      })
    }
  }
  return tags
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

/** One tag as plain text lines (also what is printed). */
export function tagLines(t: GarmentTag): string[] {
  return [t.itemName, t.categoryLine, t.orderNumber, t.brand, t.customerName, t.dateLabel, TAG_SEPARATOR]
}

/**
 * Self-contained printable document for a thermal label printer (58 mm roll by default).
 * Tags flow continuously down one strip (no forced page break, so an A4 PDF export does not produce one
 * mostly-empty page per garment). Each tag ends with the "------------" separator line and is never split
 * across a page boundary (`break-inside: avoid`).
 */
export function tagsToHtml(tags: GarmentTag[], widthMm = 58): string {
  const body = tags
    .map(
      (t) =>
        `<div class="tag">${tagLines(t)
          .map((l, i) => `<div class="${i === 0 ? "item" : i === 3 ? "brand" : "line"}">${esc(l)}</div>`)
          .join("")}</div>`
    )
    .join("")
  return `<!doctype html><html><head><meta charset="utf-8"><title>Garment tags</title><style>
@page { size: ${widthMm}mm auto; margin: 2mm; }
@media print { html, body { width: ${widthMm - 4}mm; } }
body { margin: 0; font-family: "Courier New", monospace; color: #000; }
.tag { break-inside: avoid; page-break-inside: avoid; text-align: center; padding: 2mm 0; font-size: 12px; line-height: 1.35; }
.item { font-weight: 700; font-size: 13px; }
.brand { font-weight: 700; letter-spacing: 2px; }
.line { word-break: break-word; }
</style></head><body>${body}</body></html>`
}

/** Print the tags through an isolated hidden iframe so none of the app chrome ends up on the label. */
export function printGarmentTags(tags: GarmentTag[]): boolean {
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
  doc.write(tagsToHtml(tags))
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
