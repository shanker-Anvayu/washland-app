import { NextRequest, NextResponse } from "next/server"
import { requireRole } from "@/lib/rbac"
import { prisma } from "@/lib/prisma"
import { requestFullRefund } from "@/lib/payments/service"
import { paymentErrorResponse } from "@/lib/payments/http"

/**
 * POST /api/admin/payments/[id]/refund — SUPER_ADMIN only.
 * Retries a FULL refund whose previous attempt FAILED. It never marks anything
 * refunded itself: the refund stays PENDING until the gateway confirms it.
 */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(["SUPER_ADMIN"])
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  const payment = await prisma.payment.findUnique({ where: { id }, include: { refund: true } })
  if (!payment) return NextResponse.json({ error: "Payment not found" }, { status: 404 })
  if (payment.status !== "CAPTURED" || payment.refund?.status !== "FAILED") {
    return NextResponse.json({ error: "Only a captured payment whose refund failed can be retried" }, { status: 409 })
  }
  try {
    const refund = await requestFullRefund(id, payment.refund.reason || "MANUAL_RETRY")
    if (!refund) return NextResponse.json({ error: "Refund request was rejected by the gateway" }, { status: 502 })
    return NextResponse.json({ success: true, refund: { id: refund.id, status: refund.status } })
  } catch (err) {
    return paymentErrorResponse(err, "refund retry")
  }
}
