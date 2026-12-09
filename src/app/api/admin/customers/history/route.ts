import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAdminHybrid } from "@/lib/hybrid-auth"
import { normalizeIndianMobileE164 } from "@/lib/phone"
import { balancesFor, customerPhoneWhere, customerSelect, displayName, localPhoneOf } from "@/lib/customer-lookup"

export const dynamic = "force-dynamic"

/**
 * GET /api/admin/customers/history?phone=<mobile>   (Super Admin only)
 * Profile, lifetime totals, advance / outstanding balance and the complete order history
 * (newest first) of the customer with this mobile number, across ALL stores.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAdminHybrid(request, "SUPER_ADMIN")
  if (auth instanceof NextResponse) return auth

  const e164 = normalizeIndianMobileE164(request.nextUrl.searchParams.get("phone") ?? "")
  if (!e164) {
    return NextResponse.json({ success: false, error: "Enter a valid 10-digit Indian mobile number" }, { status: 400 })
  }

  const users = await prisma.user.findMany({
    where: customerPhoneWhere(e164),
    select: customerSelect,
    orderBy: [{ phoneVerifiedAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
  })
  if (users.length === 0) {
    return NextResponse.json({ success: true, found: false, phone: e164 })
  }

  const ids = users.map((u) => u.id)
  const [balances, orders] = await Promise.all([
    balancesFor(ids),
    prisma.order.findMany({
      where: { userId: { in: ids } },
      orderBy: { createdAt: "desc" },
      take: 1000,
      select: {
        id: true,
        orderNumber: true,
        createdAt: true,
        status: true,
        paymentStatus: true,
        paymentMethod: true,
        totalAmount: true,
        pickupDate: true,
        deliveryDate: true,
        store: { select: { id: true, name: true } },
        items: { select: { quantity: true, uom: true, measure: true, noOfClothes: true, service: { select: { name: true } } } },
      },
    }),
  ])

  const live = orders.filter((o) => o.status !== "CANCELLED")
  const totalSpend = live.reduce((s, o) => s + Number(o.totalAmount), 0)
  const paid = live.filter((o) => o.paymentStatus === "PAID").reduce((s, o) => s + Number(o.totalAmount), 0)
  const advance = ids.reduce((s, id) => s + (balances.get(id)?.advance ?? 0), 0)
  const outstanding = ids.reduce((s, id) => s + (balances.get(id)?.outstanding ?? 0), 0)

  const primary = users[0]
  return NextResponse.json({
    success: true,
    found: true,
    phone: e164,
    multipleAccounts: users.length > 1,
    profile: {
      id: primary.id,
      name: displayName(primary),
      email: primary.email.endsWith("@walkin.washland.invalid") ? null : primary.email,
      phone: localPhoneOf(primary),
      verified: users.some((u) => Boolean(u.verifiedPhone)),
      walkInOnly: primary.email.endsWith("@walkin.washland.invalid"),
      joinedAt: primary.createdAt,
      isActive: primary.isActive,
    },
    totals: {
      orders: live.length,
      cancelledOrders: orders.length - live.length,
      totalSpend,
      paid,
      advance,
      outstanding,
      firstOrderAt: orders.length ? orders[orders.length - 1].createdAt : null,
      lastOrderAt: orders.length ? orders[0].createdAt : null,
    },
    orders: orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      createdAt: o.createdAt,
      store: o.store.name,
      status: o.status,
      paymentStatus: o.paymentStatus,
      paymentMethod: o.paymentMethod,
      totalAmount: Number(o.totalAmount),
      pickupDate: o.pickupDate,
      deliveryDate: o.deliveryDate,
      items: o.items.map((i) => ({
        name: i.service.name,
        quantity: i.quantity,
        uom: i.uom,
        measure: i.measure != null ? Number(i.measure) : i.quantity,
        noOfClothes: i.noOfClothes,
      })),
    })),
  })
}
