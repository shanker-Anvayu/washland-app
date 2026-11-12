/**
 * Server-side item validation + pricing for walk-in orders (shared by the order
 * endpoint and the coupon preview endpoint so both price identically).
 * Uses the existing pricing rules only (store override → franchise default → base).
 */
import { Prisma } from "@prisma/client"
import { getEffectiveServiceForStore } from "@/lib/service-pricing"
import { computeOrderItems, computeOrderTotals } from "@/lib/order-totals"

export const WALK_IN_MAX_ITEMS = 100
export const WALK_IN_MAX_QTY_PER_LINE = 1000

export type WalkInPricingResult =
  | {
      ok: true
      prepared: Array<{ serviceId: string; quantity: number; unitPrice: Prisma.Decimal }>
      computedItems: ReturnType<typeof computeOrderItems>
      totals: ReturnType<typeof computeOrderTotals>
    }
  | { ok: false; status: number; error: string }

/** Validate raw items (merging duplicate services). Pure: no DB access. */
export function parseWalkInItems(
  rawItems: unknown
): { ok: true; qtyByService: Map<string, number> } | { ok: false; status: number; error: string } {
  const items: any[] = Array.isArray(rawItems) ? rawItems : []
  if (items.length === 0) return { ok: false, status: 400, error: "Add at least one item" }
  if (items.length > WALK_IN_MAX_ITEMS) return { ok: false, status: 400, error: "Too many items" }

  const qtyByService = new Map<string, number>()
  for (const item of items) {
    const serviceId = typeof item?.serviceId === "string" ? item.serviceId : ""
    const quantity = Number(item?.quantity)
    if (!serviceId) return { ok: false, status: 400, error: "Each item must include a service" }
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > WALK_IN_MAX_QTY_PER_LINE) {
      return { ok: false, status: 400, error: "Quantities must be whole numbers greater than 0" }
    }
    qtyByService.set(serviceId, (qtyByService.get(serviceId) ?? 0) + quantity)
  }
  return { ok: true, qtyByService }
}

/** Resolve server-side prices for already-parsed items at a store. */
export async function priceWalkInItems(storeId: string, qtyByService: Map<string, number>): Promise<WalkInPricingResult> {
  const prepared: Array<{ serviceId: string; quantity: number; unitPrice: Prisma.Decimal }> = []
  try {
    for (const [serviceId, quantity] of Array.from(qtyByService.entries())) {
      const result = await getEffectiveServiceForStore(serviceId, storeId)
      if (!result) return { ok: false, status: 400, error: `Service not found: ${serviceId}` }
      if (!result.record.isAvailable) {
        return { ok: false, status: 400, error: `${result.record.service.name} is not available at this store` }
      }
      prepared.push({ serviceId, quantity, unitPrice: result.record.effectivePrice })
    }
  } catch (err) {
    return { ok: false, status: 400, error: err instanceof Error ? err.message : "Failed to resolve pricing" }
  }
  const computedItems = computeOrderItems(prepared.map((p) => ({ quantity: p.quantity, unitPrice: p.unitPrice })))
  const totals = computeOrderTotals(computedItems)
  return { ok: true, prepared, computedItems, totals }
}
