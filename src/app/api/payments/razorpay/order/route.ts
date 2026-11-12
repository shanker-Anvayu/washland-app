import { NextRequest, NextResponse } from "next/server"
import { requireRole } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { createPaymentAttempt } from "@/lib/payments/service"
import { paymentErrorResponse } from "@/lib/payments/http"

/**
 * POST /api/payments/razorpay/order  { purpose: "ORDER" | "WALLET_TOPUP" | "SUBSCRIPTION", targetId }
 * Creates (or reuses) a gateway order for a record owned by the signed-in customer.
 * The amount is computed server-side from the database; any client amount is ignored.
 */
export async function POST(request: NextRequest) {
  const auth = await requireRole(["CUSTOMER"])
  if (auth instanceof NextResponse) return auth

  let body: any
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  try {
    const { payment, target, keyId, mode, reused } = await createPaymentAttempt(auth.id, body?.purpose, body?.targetId)
    const user = await prisma.user.findUnique({ where: { id: auth.id }, select: { firstName: true, lastName: true, email: true, phone: true } })
    return NextResponse.json({
      success: true,
      mode, // "razorpay" | "mock"
      reused,
      keyId, // public key id only
      paymentId: payment.id,
      razorpayOrderId: payment.providerOrderId,
      amount: payment.amount, // paise
      currency: payment.currency,
      name: "Washland",
      description: target.description,
      prefill: {
        name: user ? `${user.firstName} ${user.lastName}`.trim() : undefined,
        email: user?.email,
        contact: user?.phone ?? undefined,
      },
    })
  } catch (err) {
    return paymentErrorResponse(err, "payment order")
  }
}
