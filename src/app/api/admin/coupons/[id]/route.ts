import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireRole } from "@/lib/rbac"
import { logActivity } from "@/lib/activity-logger"
import { couponSnapshot, diffCoupon, parseCouponInput, serializeCoupon } from "@/lib/coupon-admin"

type Params = { params: Promise<{ id: string }> }

async function usageFor(couponId: string) {
  const [activeRedemptions, totalRedemptions] = await Promise.all([
    prisma.couponRedemption.count({ where: { couponId, status: "ACTIVE" } }),
    prisma.couponRedemption.count({ where: { couponId } }),
  ])
  return { activeRedemptions, totalRedemptions }
}

/** GET /api/admin/coupons/[id] — details + redemption history (SUPER_ADMIN only) */
export async function GET(_request: NextRequest, { params }: Params) {
  const auth = await requireRole(["SUPER_ADMIN"])
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  const coupon = await prisma.coupon.findUnique({ where: { id } })
  if (!coupon) return NextResponse.json({ error: "Coupon not found" }, { status: 404 })

  const redemptions = await prisma.couponRedemption.findMany({
    where: { couponId: id },
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      user: { select: { id: true, firstName: true, lastName: true, phone: true } },
      order: { select: { id: true, orderNumber: true, status: true, storeId: true, subtotal: true, totalAmount: true } },
    },
  })

  return NextResponse.json({
    success: true,
    coupon: serializeCoupon(coupon, await usageFor(id)),
    redemptions: redemptions.map((r) => ({
      id: r.id,
      channel: r.channel,
      status: r.status,
      discountAmount: Number(r.discountAmount),
      createdAt: r.createdAt,
      releasedAt: r.releasedAt,
      customer: r.user ? { id: r.user.id, name: `${r.user.firstName} ${r.user.lastName}`.trim(), phone: r.user.phone } : null,
      order: r.order
        ? { id: r.order.id, orderNumber: r.order.orderNumber, status: r.order.status, subtotal: Number(r.order.subtotal), total: Number(r.order.totalAmount) }
        : null,
    })),
  })
}

/** PATCH /api/admin/coupons/[id] — edit and/or activate/deactivate (SUPER_ADMIN only) */
export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = await requireRole(["SUPER_ADMIN"])
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  const existing = await prisma.coupon.findUnique({ where: { id } })
  if (!existing || existing.deletedAt) return NextResponse.json({ error: "Coupon not found" }, { status: 404 })

  const { data, errors } = parseCouponInput(body ?? {}, existing)
  if (!data) return NextResponse.json({ error: "Validation failed", fields: errors }, { status: 400 })

  const changes = diffCoupon(existing, data)
  if (Object.keys(changes).length === 0) {
    return NextResponse.json({ success: true, coupon: serializeCoupon(existing, await usageFor(id)), changed: false })
  }

  if (changes.code) {
    const everUsed = await prisma.couponRedemption.count({ where: { couponId: id } })
    if (everUsed > 0) {
      return NextResponse.json({ error: "Validation failed", fields: { code: "Code cannot be changed after the coupon has been used" } }, { status: 400 })
    }
  }

  try {
    const coupon = await prisma.coupon.update({ where: { id }, data })
    const actor = { id: auth.id, email: auth.email }

    const { isActive: statusChange, ...fieldChanges } = changes
    if (statusChange) {
      await logActivity({
        type: data.isActive ? "COUPON_ACTIVATED" : "COUPON_DEACTIVATED",
        description: `Coupon ${coupon.code} ${data.isActive ? "activated" : "deactivated"}`,
        userId: auth.id,
        metadata: { couponId: id, code: coupon.code, actor, changes: { isActive: statusChange } },
      })
    }
    if (Object.keys(fieldChanges).length > 0) {
      await logActivity({
        type: "COUPON_UPDATED",
        description: `Coupon ${coupon.code} updated (${Object.keys(fieldChanges).join(", ")})`,
        userId: auth.id,
        metadata: { couponId: id, code: coupon.code, actor, changes: fieldChanges },
      })
    }

    return NextResponse.json({ success: true, coupon: serializeCoupon(coupon, await usageFor(id)), changed: true })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json({ error: "Validation failed", fields: { code: "A coupon with this code already exists" } }, { status: 409 })
    }
    console.error("coupon update error", err)
    return NextResponse.json({ error: "Failed to update coupon" }, { status: 500 })
  }
}

/** DELETE /api/admin/coupons/[id] — hard delete if never used, otherwise soft delete (SUPER_ADMIN only) */
export async function DELETE(_request: NextRequest, { params }: Params) {
  const auth = await requireRole(["SUPER_ADMIN"])
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  const existing = await prisma.coupon.findUnique({ where: { id } })
  if (!existing || existing.deletedAt) return NextResponse.json({ error: "Coupon not found" }, { status: 404 })

  const result = await prisma.$transaction(async (tx) => {
    // Lock the coupon so a concurrent order cannot redeem it mid-delete.
    await tx.$queryRaw`SELECT id FROM coupons WHERE id = ${id} FOR UPDATE`
    const everUsed = await tx.couponRedemption.count({ where: { couponId: id } })
    if (everUsed === 0) {
      await tx.coupon.delete({ where: { id } })
      return { mode: "hard" as const }
    }
    await tx.coupon.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } })
    return { mode: "soft" as const }
  })

  await logActivity({
    type: "COUPON_DELETED",
    description: `Coupon ${existing.code} deleted (${result.mode === "hard" ? "permanently" : "archived: has redemption history"})`,
    userId: auth.id,
    metadata: { couponId: id, code: existing.code, actor: { id: auth.id, email: auth.email }, mode: result.mode, coupon: couponSnapshot(existing) },
  })

  return NextResponse.json({ success: true, mode: result.mode })
}
