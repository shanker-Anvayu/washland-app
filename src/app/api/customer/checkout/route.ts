import { NextRequest, NextResponse } from "next/server"
import { requireRole } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { computeOrderItems, computeOrderTotals, normalizeCurrencyCode } from "@/lib/order-totals"
import { isCouponError, normalizeCouponCode, recordCouponRedemptionInTx, redeemCouponInTx } from "@/lib/coupons"
import { expireUnpaidOrders } from "@/lib/order-expiry"
import { getPaymentMode } from "@/lib/payments/gateway"

function generateOrderNumber() {
  return `WL-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
}

export async function POST(request: NextRequest) {
  let idempotencyKey = ""
  let customerUserId = ""

  try {
    const auth = await requireRole(["CUSTOMER"])
    if (auth instanceof NextResponse) return auth
    customerUserId = auth.id

    const body = await request.json()
    idempotencyKey = typeof body?.idempotencyKey === "string" ? body.idempotencyKey.trim() : ""
    const addressId = typeof body?.addressId === "string" ? body.addressId.trim() : ""
    // Optional coupon. Only the CODE is read; any discount/total sent by the browser is ignored.
    const couponCode = normalizeCouponCode(body?.couponCode)

    // Payment method. Pay on delivery always works; ONLINE silently falls back to it when the gateway
    // isn't configured, so a customer is never blocked with "Online payments are not configured".
    const requestedMethod = body?.paymentMethod === "COD" || body?.paymentMethod === "ONLINE" ? body.paymentMethod : null
    const onlineAvailable = getPaymentMode() !== "disabled"
    const payOnDelivery = requestedMethod === "COD" || !onlineAvailable

    // Optional scheduling + notes captured on the booking form.
    const pickupDateRaw = typeof body?.pickupDate === "string" ? new Date(body.pickupDate) : null
    const pickupDate = pickupDateRaw && !Number.isNaN(pickupDateRaw.getTime()) ? pickupDateRaw : null
    const noteLines: string[] = []
    if (typeof body?.specialInstructions === "string" && body.specialInstructions.trim()) noteLines.push(body.specialInstructions.trim().slice(0, 800))
    if (typeof body?.deliveryAddress === "string" && body.deliveryAddress.trim()) noteLines.push(`Deliver to: ${body.deliveryAddress.trim().slice(0, 300)}`)
    if (payOnDelivery) noteLines.push("Payment: Pay on delivery")
    const specialInstructions = noteLines.length ? noteLines.join(" | ") : null

    if (!idempotencyKey) {
      return NextResponse.json({ error: "idempotencyKey is required" }, { status: 400 })
    }

    if (!addressId) {
      return NextResponse.json({ error: "addressId is required" }, { status: 400 })
    }

    // Idempotency: if this key already produced an order for this user, return it.
    // The three lookups are independent, so run them together (each is a network round trip to the database).
    const [existingOrder, address, activeCart] = await Promise.all([
      prisma.order.findFirst({
        where: { userId: customerUserId, idempotencyKey },
        select: { id: true, status: true, total: true, totalAmount: true, currency: true },
      }),
      prisma.address.findFirst({ where: { id: addressId, userId: customerUserId }, select: { id: true } }),
      prisma.cart.findFirst({
        where: { userId: customerUserId, status: "ACTIVE" },
        include: { items: true },
        orderBy: { createdAt: "desc" },
      }),
    ])

    if (existingOrder) {
      return NextResponse.json({
        orderId: existingOrder.id,
        status: existingOrder.status,
        amount: Number(existingOrder.total || existingOrder.totalAmount),
        currency: existingOrder.currency,
      })
    }

    if (!address) {
      return NextResponse.json({ error: "Address not found for customer" }, { status: 404 })
    }

    if (!activeCart) {
      return NextResponse.json({ error: "No active cart found" }, { status: 400 })
    }

    if (!activeCart.storeId) {
      return NextResponse.json({ error: "Please select a store before checkout" }, { status: 400 })
    }

    if (activeCart.items.length < 1) {
      return NextResponse.json({ error: "Cart must contain at least one item" }, { status: 400 })
    }

    const store = await prisma.store.findFirst({
      where: {
        id: activeCart.storeId,
        isActive: true,
      },
      select: { id: true },
    })

    if (!store) {
      return NextResponse.json({ error: "Selected store is invalid or inactive" }, { status: 400 })
    }

    const computedItems = computeOrderItems(
      activeCart.items.map((item) => ({
        quantity: item.quantity,
        unitPrice: item.unitPrice
      }))
    )
    const totals = computeOrderTotals(computedItems, {
      currency: normalizeCurrencyCode(activeCart.currency)
    })

    // Best-effort: cancel this customer's own stale unpaid orders first (releases their
    // coupon uses). No-op unless UNPAID_ORDER_EXPIRY_ENABLED=true.
    await expireUnpaidOrders({ userId: customerUserId }).catch((err) => console.error("unpaid-order expiry failed", err))

    const createdOrder = await prisma.$transaction(async (tx) => {
      // Coupon: validated + locked inside this transaction; discount computed server-side.
      const coupon = couponCode
        ? await redeemCouponInTx(tx, {
            code: couponCode,
            subtotal: totals.subtotal,
            channel: "ONLINE",
            userId: customerUserId,
          })
        : null
      const finalTotals = coupon
        ? computeOrderTotals(computedItems, { currency: totals.currency, discount: coupon.discount })
        : totals

      const order = await tx.order.create({
        data: {
          orderNumber: generateOrderNumber(),
          idempotencyKey,
          userId: customerUserId,
          storeId: activeCart.storeId as string,
          addressId: address.id,
          // Nothing to pay (e.g. 100% coupon): confirmed immediately, no payment gateway involved.
          // Pay on delivery: placed as PENDING for the store to confirm, nothing awaits an online payment.
          status: finalTotals.total.lte(0) ? "CONFIRMED" : payOnDelivery ? "PENDING" : "PAYMENT_PENDING",
          paymentStatus: finalTotals.total.lte(0) ? "PAID" : "PENDING",
          ...(pickupDate ? { pickupDate } : {}),
          ...(specialInstructions ? { specialInstructions } : {}),
          currency: finalTotals.currency,
          subtotal: finalTotals.subtotal,
          discount: finalTotals.discount,
          tax: finalTotals.tax,
          total: finalTotals.total,
          totalAmount: finalTotals.totalAmount,
          items: {
            create: activeCart.items.map((item, index) => ({
              serviceId: item.serviceId,
              quantity: computedItems[index].quantity,
              unitPrice: computedItems[index].unitPrice,
              lineTotal: computedItems[index].lineTotal,
              price: computedItems[index].unitPrice,
            })),
          },
        },
        select: {
          id: true,
          status: true,
          total: true,
          totalAmount: true,
          currency: true,
          subtotal: true,
          discount: true,
        },
      })

      if (coupon) {
        await recordCouponRedemptionInTx(tx, {
          coupon: coupon.coupon,
          userId: customerUserId,
          orderId: order.id,
          discount: coupon.discount,
          channel: "ONLINE",
        })
      }

      await tx.cart.update({
        where: { id: activeCart.id },
        data: { status: "CONVERTED" },
      })

      return { ...order, couponCode: coupon ? coupon.coupon.code : null }
    }, { maxWait: 15000, timeout: 30000 })

    return NextResponse.json({
      orderId: createdOrder.id,
      status: createdOrder.status,
      amount: Number(createdOrder.total || createdOrder.totalAmount),
      currency: createdOrder.currency,
      subtotal: Number(createdOrder.subtotal),
      discount: Number(createdOrder.discount),
      couponCode: createdOrder.couponCode,
      // Online payment needed? (false for zero-value orders, which are confirmed immediately)
      paymentRequired: createdOrder.status === "PAYMENT_PENDING",
      paymentMethod: payOnDelivery ? "COD" : "ONLINE",
    })
  } catch (error: any) {
    // Invalid / expired / exhausted coupon: nothing was written (transaction rolled back).
    if (isCouponError(error)) {
      return NextResponse.json({ error: error.message, couponError: error.code }, { status: 400 })
    }

    // In concurrent retries, unique constraint can fire. Return existing idempotent order.
    if (error?.code === "P2002" && customerUserId && idempotencyKey) {
      try {
        const existingOrder = await prisma.order.findFirst({
          where: {
            userId: customerUserId,
            idempotencyKey,
          },
          select: {
            id: true,
            status: true,
            total: true,
            totalAmount: true,
            currency: true,
          },
        })
        if (existingOrder) {
          return NextResponse.json({
            orderId: existingOrder.id,
            status: existingOrder.status,
            amount: Number(existingOrder.total || existingOrder.totalAmount),
            currency: existingOrder.currency,
          })
        }
      } catch {
        // Fall through to generic error response
      }
    }

    console.error("Checkout error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
