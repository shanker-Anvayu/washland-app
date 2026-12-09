/**
 * Customer lookup helpers shared by the walk-in POS (customer picker) and the Super Admin
 * "customer history by mobile number" page.
 *
 *   advance     = wallet balance (money the customer has stored with Washland)
 *   outstanding = total of the customer's non-cancelled orders that are still unpaid
 */
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { legacyPhoneVariants, normalizeIndianMobileE164, e164ToLocal } from "@/lib/phone"

/** Where clause matching customer accounts that use this mobile number in any stored format. */
export function customerPhoneWhere(e164: string): Prisma.UserWhereInput {
  return {
    role: "CUSTOMER",
    OR: [{ verifiedPhone: e164 }, { phone: { in: legacyPhoneVariants(e164) } }],
  }
}

export interface CustomerBalances {
  advance: number
  outstanding: number
}

/** Advance + outstanding for a set of customer ids, in two grouped queries. */
export async function balancesFor(userIds: string[]): Promise<Map<string, CustomerBalances>> {
  const out = new Map<string, CustomerBalances>(userIds.map((id) => [id, { advance: 0, outstanding: 0 }]))
  if (userIds.length === 0) return out

  const [wallets, unpaid] = await Promise.all([
    prisma.wallet.findMany({ where: { userId: { in: userIds } }, select: { userId: true, balance: true } }),
    prisma.order.groupBy({
      by: ["userId"],
      where: { userId: { in: userIds }, paymentStatus: "PENDING", status: { notIn: ["CANCELLED", "PAYMENT_PENDING"] } },
      _sum: { totalAmount: true },
    }),
  ])
  for (const w of wallets) out.get(w.userId)!.advance = Number(w.balance)
  for (const u of unpaid) out.get(u.userId)!.outstanding = Number(u._sum.totalAmount ?? 0)
  return out
}

export const customerSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  verifiedPhone: true,
  isActive: true,
  createdAt: true,
} satisfies Prisma.UserSelect

export function displayName(u: { firstName: string; lastName: string }): string {
  return `${u.firstName} ${u.lastName && u.lastName !== "-" ? u.lastName : ""}`.trim()
}

/** 10-digit local number for display ("" when unknown). */
export function localPhoneOf(u: { phone: string | null; verifiedPhone: string | null }): string {
  const e164 = normalizeIndianMobileE164(u.verifiedPhone ?? u.phone ?? "")
  return e164 ? e164ToLocal(e164) : (u.phone ?? "")
}
