import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireAdminHybrid } from "@/lib/hybrid-auth"
import { getScope, scopeWhereForOrders } from "@/lib/scope"
import { normalizeIndianMobileE164 } from "@/lib/phone"
import { balancesFor, customerPhoneWhere, customerSelect, displayName, localPhoneOf } from "@/lib/customer-lookup"
import { WALK_IN_ADDRESS_TITLE } from "@/lib/walk-in"

export const dynamic = "force-dynamic"

/**
 * GET /api/admin/customers/lookup?q=<name or mobile>
 * Customer picker for the walk-in POS.
 *  - A full mobile number finds that customer from any store (their verified number is reused without a new OTP).
 *  - A name / partial number search is limited, for store admins, to customers who have ordered at their own store.
 * Each result carries advance (wallet) and outstanding (unpaid orders) balances.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAdminHybrid(request, ["SUPER_ADMIN", "STORE_ADMIN"])
  if (auth instanceof NextResponse) return auth
  const scope = getScope(auth)

  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100)
  if (q.length < 2) return NextResponse.json({ success: true, customers: [] })

  const e164 = normalizeIndianMobileE164(q)
  const digits = q.replace(/\D/g, "")

  const clauses: Prisma.UserWhereInput[] = []
  if (e164) {
    clauses.push(customerPhoneWhere(e164))
  } else {
    const ownStore: Prisma.UserWhereInput = scope.role === "SUPER_ADMIN" ? {} : { orders: { some: scopeWhereForOrders(scope) } }
    const text: Prisma.UserWhereInput[] = [
      { firstName: { contains: q, mode: "insensitive" } },
      { lastName: { contains: q, mode: "insensitive" } },
    ]
    if (digits.length >= 3) text.push({ phone: { contains: digits } }, { verifiedPhone: { contains: digits } })
    clauses.push({ role: "CUSTOMER", AND: [ownStore, { OR: text }] })
  }

  const users = await prisma.user.findMany({
    where: { isActive: true, OR: clauses },
    select: {
      ...customerSelect,
      // Saved delivery addresses (the store-counter "Walk-in" address is implicit and not listed).
      addresses: {
        where: { title: { not: WALK_IN_ADDRESS_TITLE } },
        select: { id: true, title: true, street: true, city: true, state: true, zipCode: true, isDefault: true },
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
        take: 10,
      },
    },
    orderBy: [{ phoneVerifiedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: 15,
  })
  const balances = await balancesFor(users.map((u) => u.id))

  return NextResponse.json({
    success: true,
    customers: users.map((u) => ({
      id: u.id,
      name: displayName(u),
      phone: localPhoneOf(u),
      verified: Boolean(u.verifiedPhone),
      advance: balances.get(u.id)?.advance ?? 0,
      outstanding: balances.get(u.id)?.outstanding ?? 0,
      addresses: u.addresses,
    })),
  })
}
