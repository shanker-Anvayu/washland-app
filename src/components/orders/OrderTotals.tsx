"use client"

/**
 * Subtotal / coupon / tax / payable-total block for order detail pages.
 * Always shows the amounts SAVED on the order (computed server-side), never a
 * client-side recomputation. Older orders without a stored subtotal fall back
 * to the line-item sum for the subtotal row only.
 */
export interface OrderTotalsInput {
  totalAmount: number | string
  subtotal?: number | string | null
  discount?: number | string | null
  tax?: number | string | null
  couponRedemption?: { codeSnapshot: string; status: "ACTIVE" | "RELEASED" } | null
  items: Array<{ price: number | string; quantity: number }>
}

const inr = (n: number) => `INR ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export default function OrderTotals({ order }: { order: OrderTotalsInput }) {
  const itemsSubtotal = order.items.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0)
  const savedSubtotal = Number(order.subtotal ?? 0)
  const subtotal = savedSubtotal > 0 ? savedSubtotal : itemsSubtotal
  const discount = Number(order.discount ?? 0)
  const tax = Number(order.tax ?? 0)
  const payable = Number(order.totalAmount)

  const row = { display: "flex", justifyContent: "space-between" } as const

  return (
    <div style={{ marginTop: "0.75rem", marginLeft: "auto", maxWidth: "22rem", display: "grid", gap: "0.3rem", fontSize: "0.95rem" }}>
      <div style={row}>
        <span>Subtotal</span>
        <span>{inr(subtotal)}</span>
      </div>
      {discount > 0 && (
        <div style={{ ...row, color: "#047857" }}>
          <span>
            {order.couponRedemption ? `Coupon ${order.couponRedemption.codeSnapshot}` : "Discount"}
            {order.couponRedemption?.status === "RELEASED" ? " (use released)" : ""}
          </span>
          <span>-{inr(discount)}</span>
        </div>
      )}
      {tax > 0 && (
        <div style={row}>
          <span>Tax</span>
          <span>{inr(tax)}</span>
        </div>
      )}
      <div style={{ ...row, fontWeight: 700, borderTop: "1px solid #e2e8f0", paddingTop: "0.4rem" }}>
        <span>Total payable</span>
        <span>{inr(payable)}</span>
      </div>
    </div>
  )
}
