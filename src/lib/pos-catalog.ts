/**
 * Walk-in POS catalog helpers (client + server safe — no Prisma imports).
 *
 * The counter POS groups services into six fixed buttons. A service may carry an explicit
 * `posCategory`; when it does not (older catalog rows) the category is derived from its
 * name / catalog category so existing data keeps working.
 */
export type PosCategoryKey = "DRY_CLEANING" | "EXPRESS" | "HOUSEHOLD" | "IRON_ONLY" | "WASH_AND_FOLD" | "WASH_AND_IRON"
export type Uom = "NOS" | "KG"

export const POS_CATEGORIES: { key: PosCategoryKey; label: string; button: string }[] = [
  { key: "DRY_CLEANING", label: "Dry Cleaning", button: "DRY CLEANING" },
  { key: "EXPRESS", label: "Express", button: "EXPRESS" },
  { key: "HOUSEHOLD", label: "Household", button: "HOUSEHOLD" },
  { key: "IRON_ONLY", label: "Iron Only", button: "IRON ONLY" },
  { key: "WASH_AND_FOLD", label: "Wash and Fold", button: "WASH AND FOLD" },
  { key: "WASH_AND_IRON", label: "Wash and Iron", button: "WASH AND IRON" },
]

export const POS_CATEGORY_KEYS = POS_CATEGORIES.map((c) => c.key)

export function isPosCategoryKey(value: unknown): value is PosCategoryKey {
  return typeof value === "string" && (POS_CATEGORY_KEYS as string[]).includes(value)
}

export function posCategoryLabel(key: PosCategoryKey): string {
  return POS_CATEGORIES.find((c) => c.key === key)?.label ?? key
}

const HOUSEHOLD_WORDS = [
  "bed sheet", "bedsheet", "blanket", "quilt", "comforter", "duvet", "pillow", "curtain", "sofa", "carpet",
  "doormat", "towel", "home linen", "mattress", "cushion", "table cloth", "tablecloth",
]

/** Which POS button does this service live under? */
export function posCategoryOf(service: { name: string; category?: string | null; posCategory?: string | null }): PosCategoryKey {
  if (isPosCategoryKey(service.posCategory)) return service.posCategory
  const name = ` ${service.name.toLowerCase()} `
  const cat = ` ${(service.category ?? "").toLowerCase()} `
  const text = `${name}${cat}`
  if (text.includes("express") || text.includes("same day")) return "EXPRESS"
  if (/wash\s*(&|and)\s*fold/.test(text)) return "WASH_AND_FOLD"
  if (/wash\s*(&|and)\s*iron/.test(text) || text.includes("wash, iron")) return "WASH_AND_IRON"
  if (text.includes("iron only") || text.includes("steam iron") || /^\s*iron\b/.test(service.name.toLowerCase())) return "IRON_ONLY"
  if (HOUSEHOLD_WORDS.some((w) => text.includes(w))) return "HOUSEHOLD"
  return "DRY_CLEANING"
}

export function normalizeUom(value: unknown): Uom {
  return String(value ?? "").toUpperCase() === "KG" ? "KG" : "NOS"
}

export function uomLabel(uom: Uom | string): string {
  return normalizeUom(uom) === "KG" ? "Kg" : "Nos"
}

// ---------------------------------------------------------------------------------------------
// Dry Cleaning segments (Mens / Womens / Kids) — derived from the service's catalog category, so a
// Super Admin moves an item between tabs by changing its category in Services (no schema change).
// Rate-card categories: "Dry Cleaning - Mens", "Dry Cleaning - Womens", "Dry Cleaning - Kids".
// ---------------------------------------------------------------------------------------------
export type PosSegment = "MENS" | "WOMENS" | "KIDS"

export const DRY_CLEANING_SEGMENTS: { key: PosSegment | "ALL"; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "MENS", label: "Mens" },
  { key: "WOMENS", label: "Womens" },
  { key: "KIDS", label: "Kids" },
]

/** Mens / Womens / Kids from the catalog category name; null when the category does not say. */
export function segmentOf(service: { category?: string | null }): PosSegment | null {
  const text = ` ${(service.category ?? "").toLowerCase()} `
  if (/\b(kids?|child|children|baby)\b/.test(text)) return "KIDS"
  // Check women before men: "womens" contains "mens".
  if (/\b(women'?s?|womens|ladies|female)\b/.test(text)) return "WOMENS"
  if (/\b(men'?s?|mens|gents|male)\b/.test(text)) return "MENS"
  return null
}

export function segmentLabel(segment: PosSegment | null): string {
  return segment === "MENS" ? "Mens" : segment === "WOMENS" ? "Womens" : segment === "KIDS" ? "Kids" : "Adult"
}

/** Compact category used on thermal tag line 1, e.g. "Adult (Wash&Fold)". */
export const TAG_CATEGORY_SHORT: Record<PosCategoryKey, string> = {
  DRY_CLEANING: "DryClean",
  EXPRESS: "Express",
  HOUSEHOLD: "Household",
  IRON_ONLY: "Iron",
  WASH_AND_FOLD: "Wash&Fold",
  WASH_AND_IRON: "Wash&Iron",
}

// Pickup / delivery windows offered at the counter (stored as free text in orders.pickupTime / deliveryTime).
export const POS_TIME_SLOTS = [
  "09:00 AM - 11:00 AM",
  "11:00 AM - 01:00 PM",
  "01:00 PM - 03:00 PM",
  "03:00 PM - 05:00 PM",
  "05:00 PM - 07:00 PM",
  "07:00 PM - 09:00 PM",
]

/** Name shown on bills: "Shirt (Kids)" for segmented items so Mens / Kids lines with the same name are distinct. */
export function serviceDisplayName(service: { name: string; category?: string | null }): string {
  const seg = segmentOf({ category: service.category })
  if (!seg) return service.name
  const label = segmentLabel(seg)
  return new RegExp(`\\b${label}\\b`, "i").test(service.name) ? service.name : `${service.name} (${label})`
}
