import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireRole } from "@/lib/rbac"
import { logActivity } from "@/lib/activity-logger"
import { couponSnapshot, parseCouponInput, serializeCoupon } from "@/lib/coupon-admin"

/** GET /api/admin/coupons?status=all|active|inactive|expired|scheduled&search=&includeDeleted=true — SUPER_ADMIN only */
export async function GET(request: NextRequest) {
  const auth = await requireRole(["SUPER_ADMIN"])
  if (auth instanceof NextResponse) return auth

  const { searchParams } = new URL(request.url)
  const search = (searchParams.get("search") || "").trim().toUpperCase()
  const status = (searchParams.get("status") || "all").toLowerCase()
  const includeDeleted = searchParams.get("includeDeleted") === "true"

  const coupons = await prisma.coupon.findMany({
    where: {
      ...(includeDeleted ? {} : { deletedAt: null }),
      ...(search ? { code: { contains: search } } : {}),
    },
    orderBy: { createdAt: "desc" },
  })

  const counts = await prisma.couponRedemption.groupBy({
    by: ["couponId", "status"],
    where: { couponId: { in: coupons.map((c) => c.id) } },
    _count: { _all: true },
  })
  const usage = new Map<string, { activeRedemptions: number; totalRedemptions: number }>()
  for (const row of counts) {
    const u = usage.get(row.couponId) ?? { activeRedemptions: 0, totalRedemptions: 0 }
    u.totalRedemptions += row._count._all
    if (row.status === "ACTIVE") u.activeRedemptions += row._count._all
    usage.set(row.couponId, u)
  }

  const list = coupons
    .map((c) => serializeCoupon(c, usage.get(c.id)))
    .filter((c) => status === "all" || c.status.toLowerCase() === status)

  return NextResponse.json({ success: true, coupons: list })
}

/** POST /api/admin/coupons — create (SUPER_ADMIN only) */
export async function POST(request: NextRequest) {
  const auth = await requireRole(["SUPER_ADMIN"])
  if (auth instanceof NextResponse) return auth

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  const { data, errors } = parseCouponInput(body ?? {})
  if (!data) return NextResponse.json({ error: "Validation failed", fields: errors }, { status: 400 })

  try {
    const coupon = await prisma.coupon.create({ data: { ...data, createdById: auth.id } })
    await logActivity({
      type: "COUPON_CREATED",
      description: `Coupon ${coupon.code} created`,
      userId: auth.id,
      metadata: { couponId: coupon.id, code: coupon.code, actor: { id: auth.id, email: auth.email }, coupon: couponSnapshot(coupon) },
    })
    return NextResponse.json({ success: true, coupon: serializeCoupon(coupon) }, { status: 201 })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json({ error: "Validation failed", fields: { code: "A coupon with this code already exists" } }, { status: 409 })
    }
    console.error("coupon create error", err)
    return NextResponse.json({ error: "Failed to create coupon" }, { status: 500 })
  }
}
