/**
 * Server-side item validation + pricing for walk-in orders (shared by the order
 * endpoint and the coupon preview endpoint so both price identically).
 * Uses the existing pricing rules only (store override → franchise default → base).
 *
 * A line is { serviceId, measure, noOfClothes?, remark? } where `measure` is the POS "No / Kg":
 *  - NOS services: a whole number of pieces.
 *  - KG services : weight in kg (up to 2 decimals); `noOfClothes` records how many garments are in it.
 * (`quantity` is accepted as an alias of `measure` for older clients.)
 * Line total = unit price × measure, rounded to 2 decimals.
 */
import { Prisma } from "@prisma/client"
import { getEffectiveServiceForStore } from "@/lib/service-pricing"
import { computeOrderTotals, type ComputedMonetaryItem } from "@/lib/order-totals"
import { normalizeUom, type Uom } from "@/lib/pos-catalog"

export const WALK_IN_MAX_ITEMS = 100
export const WALK_IN_MAX_QTY_PER_LINE = 1000
export const WALK_IN_MAX_CLOTHES_PER_LINE = 5000
export const WALK_IN_MAX_REMARK = 120

export interface ParsedWalkInLine {
  serviceId: string
  measure: number
  noOfClothes: number | null
  remark: string | null
}

export interface PreparedWalkInLine {
  serviceId: string
  serviceName: string
  uom: Uom
  measure: Prisma.Decimal
  quantity: number
  noOfClothes: number | null
  remark: string | null
  unitPrice: Prisma.Decimal
}

export type WalkInPricingResult =
  | {
      ok: true
      prepared: PreparedWalkInLine[]
      computedItems: ComputedMonetaryItem[]
      totals: ReturnType<typeof computeOrderTotals>
    }
  | { ok: false; status: number; error: string }

type Fail = { ok: false; status: number; error: string }

/** Validate raw items. Pure: no DB access. Lines are kept separate (same service may appear with different remarks). */
export function parseWalkInItems(rawItems: unknown): { ok: true; lines: ParsedWalkInLine[] } | Fail {
  const items: any[] = Array.isArray(rawItems) ? rawItems : []
  if (items.length === 0) return { ok: false, status: 400, error: "Add at least one item" }
  if (items.length > WALK_IN_MAX_ITEMS) return { ok: false, status: 400, error: "Too many items" }

  const lines: ParsedWalkInLine[] = []
  for (const item of items) {
    const serviceId = typeof item?.serviceId === "string" ? item.serviceId : ""
    if (!serviceId) return { ok: false, status: 400, error: "Each item must include a service" }

    const rawMeasure = item?.measure ?? item?.quantity
    const measure = typeof rawMeasure === "string" ? Number(rawMeasure) : rawMeasure
    if (typeof measure !== "number" || !Number.isFinite(measure) || measure <= 0 || measure > WALK_IN_MAX_QTY_PER_LINE) {
      return { ok: false, status: 400, error: `"No / Kg" must be a number greater than 0 (max ${WALK_IN_MAX_QTY_PER_LINE})` }
    }

    let noOfClothes: number | null = null
    const rawClothes = item?.noOfClothes
    if (rawClothes !== undefined && rawClothes !== null && rawClothes !== "") {
      const n = Number(rawClothes)
      if (!Number.isInteger(n) || n < 0 || n > WALK_IN_MAX_CLOTHES_PER_LINE) {
        return { ok: false, status: 400, error: `"No Of Clothes" must be a whole number between 0 and ${WALK_IN_MAX_CLOTHES_PER_LINE}` }
      }
      noOfClothes = n > 0 ? n : null
    }

    const remark = typeof item?.remark === "string" ? item.remark.trim().slice(0, WALK_IN_MAX_REMARK) || null : null
    lines.push({ serviceId, measure, noOfClothes, remark })
  }
  return { ok: true, lines }
}

/** Resolve server-side prices for already-parsed lines at a store. */
export async function priceWalkInItems(storeId: string, lines: ParsedWalkInLine[]): Promise<WalkInPricingResult> {
  const prepared: PreparedWalkInLine[] = []
  const cache = new Map<string, Awaited<ReturnType<typeof getEffectiveServiceForStore>>>()
  try {
    for (const line of lines) {
      let result = cache.get(line.serviceId)
      if (result === undefined) {
        result = await getEffectiveServiceForStore(line.serviceId, storeId)
        cache.set(line.serviceId, result)
      }
      if (!result) return { ok: false, status: 400, error: `Service not found: ${line.serviceId}` }
      const svc = result.record.service
      if (!result.record.isAvailable) {
        return { ok: false, status: 400, error: `${svc.name} is not available at this store` }
      }
      const uom = normalizeUom((svc as { uom?: string }).uom)
      let measure = new Prisma.Decimal(line.measure)
      if (uom === "NOS") {
        if (!Number.isInteger(line.measure)) {
          return { ok: false, status: 400, error: `${svc.name} is sold per piece — enter a whole number` }
        }
      } else {
        measure = measure.toDecimalPlaces(2)
        if (measure.lte(0)) return { ok: false, status: 400, error: `${svc.name}: enter a weight of at least 0.01 kg` }
      }
      prepared.push({
        serviceId: line.serviceId,
        serviceName: svc.name,
        uom,
        measure,
        quantity: uom === "NOS" ? line.measure : Math.max(1, Math.ceil(measure.toNumber())),
        noOfClothes: line.noOfClothes,
        remark: line.remark,
        unitPrice: result.record.effectivePrice,
      })
    }
  } catch (err) {
    return { ok: false, status: 400, error: err instanceof Error ? err.message : "Failed to resolve pricing" }
  }
  const computedItems: ComputedMonetaryItem[] = prepared.map((p) => ({
    quantity: p.quantity,
    unitPrice: p.unitPrice,
    lineTotal: p.unitPrice.mul(p.measure).toDecimalPlaces(2),
  }))
  const totals = computeOrderTotals(computedItems)
  return { ok: true, prepared, computedItems, totals }
}
