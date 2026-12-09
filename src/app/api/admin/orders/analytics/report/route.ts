import { NextRequest, NextResponse } from "next/server"
import { requireAdminHybrid } from "@/lib/hybrid-auth"
import { prisma } from "@/lib/prisma"
import { customTrendBuckets, customWindow, periodWindow, trendBuckets, type ReportPeriod } from "@/lib/report-periods"

export const dynamic = "force-dynamic"

type Bucket = "CASH" | "UPI" | "CARD" | "ONLINE_OTHER"

/**
 * GET /api/admin/orders/analytics/report?period=daily|monthly|quarterly&offset=0
 * GET /api/admin/orders/analytics/report?period=custom&from=YYYY-MM-DD&to=YYYY-MM-DD   (inclusive IST days, max 366)
 *
 * Aggregates real orders for the window: totals, Cash / UPI / Card split, top services and a trend series.
 * - Walk-in orders record their counter payment method (CASH / UPI / CARD) and are bucketed by it.
 * - Cash  = orders with no captured gateway payment and no recorded method (pay on delivery).
 * - UPI / Card = captured Razorpay payments, classified from the gateway's own `method` on the webhook event.
 * - Online (other) = captured online payments whose method the gateway has not reported (wallets, netbanking...).
 * Revenue excludes cancelled orders.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAdminHybrid(request, "SUPER_ADMIN")
  if (auth instanceof NextResponse) return auth

  try {
    const sp = request.nextUrl.searchParams
    const p = sp.get("period")
    const period: ReportPeriod | "custom" = p === "monthly" || p === "quarterly" || p === "custom" ? p : "daily"
    const offset = period === "custom" ? 0 : Math.max(-60, Math.min(0, Number.parseInt(sp.get("offset") || "0", 10) || 0))
    let win
    if (period === "custom") {
      const custom = customWindow(sp.get("from"), sp.get("to"))
      if (!custom.ok) return NextResponse.json({ success: false, error: custom.error }, { status: 400 })
      win = custom.window
    } else {
      win = periodWindow(period, offset)
    }

    const orders = await prisma.order.findMany({
      where: { createdAt: { gte: win.start, lt: win.end }, status: { not: "CANCELLED" } },
      select: {
        id: true,
        createdAt: true,
        totalAmount: true,
        paymentStatus: true,
        paymentMethod: true,
        payments: { where: { status: "CAPTURED" }, select: { providerPaymentId: true } },
        items: { select: { quantity: true, lineTotal: true, price: true, service: { select: { name: true } } } },
      },
    })

    // Which method did the gateway report for each captured payment?
    const paymentIds = orders.flatMap((o) => o.payments.map((x) => x.providerPaymentId).filter((x): x is string => !!x))
    const methodByPayment = new Map<string, string>()
    if (paymentIds.length) {
      const events = await prisma.paymentWebhookEvent.findMany({
        where: {
          event: { in: ["payment.captured", "payment.authorized"] },
          receivedAt: { gte: new Date(win.start.getTime() - 7 * 86400_000) },
        },
        select: { payload: true },
      })
      for (const ev of events) {
        const ent = (ev.payload as any)?.payload?.payment?.entity
        if (ent?.id && ent?.method) methodByPayment.set(String(ent.id), String(ent.method).toLowerCase())
      }
    }

    const bucketOf = (o: (typeof orders)[number]): Bucket => {
      const recorded = (o.paymentMethod ?? "").toUpperCase()
      if (o.payments.length === 0 && (recorded === "CASH" || recorded === "UPI" || recorded === "CARD")) return recorded
      if (o.payments.length === 0) return "CASH"
      const method = o.payments.map((x) => (x.providerPaymentId ? methodByPayment.get(x.providerPaymentId) : undefined)).find(Boolean)
      if (method === "upi") return "UPI"
      if (method === "card") return "CARD"
      return "ONLINE_OTHER"
    }

    const payment: Record<Bucket, { orders: number; revenue: number }> = {
      CASH: { orders: 0, revenue: 0 },
      UPI: { orders: 0, revenue: 0 },
      CARD: { orders: 0, revenue: 0 },
      ONLINE_OTHER: { orders: 0, revenue: 0 },
    }
    const services = new Map<string, { name: string; quantity: number; revenue: number }>()
    let revenue = 0
    let collected = 0

    for (const o of orders) {
      const amount = Number(o.totalAmount)
      revenue += amount
      if (o.paymentStatus === "PAID") collected += amount
      const b = bucketOf(o)
      payment[b].orders += 1
      payment[b].revenue += amount
      for (const it of o.items) {
        const name = it.service?.name || "Unknown service"
        const row = services.get(name) || { name, quantity: 0, revenue: 0 }
        row.quantity += it.quantity
        // lineTotal is exact for per-kg lines (quantity is the rounded-up kg); legacy rows have lineTotal 0.
        row.revenue += Number(it.lineTotal) > 0 ? Number(it.lineTotal) : Number(it.price) * it.quantity
        services.set(name, row)
      }
    }

    const trend = (period === "custom" ? customTrendBuckets(win) : trendBuckets(period, win)).map((b) => {
      const inB = orders.filter((o) => o.createdAt >= b.start && o.createdAt < b.end)
      return { label: b.label, orders: inB.length, revenue: inB.reduce((s, o) => s + Number(o.totalAmount), 0) }
    })

    return NextResponse.json({
      success: true,
      report: {
        period,
        offset,
        label: win.label,
        start: win.start.toISOString(),
        end: win.end.toISOString(),
        totals: { orders: orders.length, revenue, collected, avgOrderValue: orders.length ? revenue / orders.length : 0 },
        payment,
        topServices: Array.from(services.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 8),
        trend,
      },
    })
  } catch (error) {
    console.error("order report error", error)
    return NextResponse.json({ error: "Failed to build report" }, { status: 500 })
  }
}
