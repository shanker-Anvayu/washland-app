/**
 * The five primary Washland service groups, in the order the client asked for. The landing-page
 * "Our Services" section and the booking catalog both read from here so they always agree.
 */
export type ServiceGroupKey = "wash-fold" | "wash-iron" | "dry-cleaning" | "specialty-express" | "commercial"

export interface ServiceGroup {
  key: ServiceGroupKey
  title: string
  /** Headline "starting at" price, shown on the landing page and above the booking list. */
  startingAt: string | null
  blurb: string
}

export const SERVICE_GROUPS: ServiceGroup[] = [
  {
    key: "wash-fold",
    title: "Wash & Fold",
    startingAt: "₹20 / piece",
    blurb: "Everyday clothes washed, dried and neatly folded. Also available per kg.",
  },
  {
    key: "wash-iron",
    title: "Wash & Iron",
    startingAt: "₹25 / piece",
    blurb: "Washed and steam-pressed so clothes come back crisp and ready to wear.",
  },
  {
    key: "dry-cleaning",
    title: "Dry Cleaning",
    startingAt: "₹50 / piece",
    blurb:
      "Everyday wear, traditional outfits like sarees, lehengas, kurtas, sherwanis and suits, and household items like curtains, blankets, bed sheets and duvets.",
  },
  {
    key: "specialty-express",
    title: "Specialty & Express Care",
    startingAt: null,
    blurb: "Stain removal, saree rolling and polishing, shoe and bag cleaning, and express dry cleaning.",
  },
  {
    key: "commercial",
    title: "Commercial Laundry",
    startingAt: null,
    blurb: "Bulk laundry for hotels, salons, clinics, restaurants, gyms and offices, with weekly schedules.",
  },
]

const SPECIALTY_WORDS = [
  "stain", "shoe", "sneaker", "handbag", "bag ", " bag", "express", "same day", "teddy", "carpet",
  "doormat", "stroller", "deodor", "coating", "anti-bacterial", "softener", "rolling", "polish",
]

/** Which group does a catalog service belong to? Anything unrecognised is treated as dry cleaning. */
export function groupOfService(service: { name: string; category?: string | null }): Exclude<ServiceGroupKey, "commercial"> {
  const name = ` ${service.name.toLowerCase()} `
  if (SPECIALTY_WORDS.some((w) => name.includes(w))) return "specialty-express"
  if (name.includes("dry clean")) return "dry-cleaning"
  if (name.trimStart().startsWith("wash & fold") || name.includes("wash and fold")) return "wash-fold"
  if (name.includes("wash & iron") || name.includes("wash, iron") || name.includes("steam iron") || name.includes(" iron")) return "wash-iron"
  return "dry-cleaning"
}

/** Unit parsed from names like "Wash & Fold (per kg)" so prices read "₹79 / kg". */
export function unitOfService(name: string): string | null {
  const m = name.match(/\(per ([a-z ]+)\)/i)
  if (m) return m[1].trim().toLowerCase().replace("sq ft", "sq ft")
  return null
}

export function displayServiceName(name: string): string {
  return name.replace(/\s*\(per [a-z ]+\)\s*$/i, "").trim()
}
