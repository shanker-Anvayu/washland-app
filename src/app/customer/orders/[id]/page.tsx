"use client"

import Link from "next/link"
import { useEffect, useState, type ReactNode } from "react"
import { useParams, useRouter } from "next/navigation"
import CustomerDashboardLayout from "@/components/CustomerDashboardLayout"
import { useToast } from "@/components/ToastProvider"
import OrderProgressStepper from "@/components/orders/OrderProgressStepper"
import { Button, Card, buttonStyles } from "@/components/ui"
import { OrderStatusBadge } from "@/components/customer/OrderParts"
import { ArrowLeft } from "lucide-react"
import OrderTotals from "@/components/orders/OrderTotals"
import { itemLineTotal, itemQtyText } from "@/lib/walk-in"
import { payWithRazorpay } from "@/lib/payments/client"
import { statusLabel, type OrderStatusValue } from "@/lib/orderStatus"

interface OrderDetail {
  id: string
  orderNumber: string
  status: OrderStatusValue
  paymentStatus: string
  totalAmount: number
  subtotal?: number | string | null
  discount?: number | string | null
  tax?: number | string | null
  couponRedemption?: { codeSnapshot: string; status: "ACTIVE" | "RELEASED" } | null
  createdAt: string
  updatedAt: string
  pickupDate?: string | null
  deliveryDate?: string | null
  specialInstructions?: string | null
  store: {
    id: string
    name: string
    city?: string
    state?: string
    phone?: string | null
  }
  address: {
    street: string
    city: string
    state: string
    zipCode: string
  } | null
  items: Array<{
    id: string
    quantity: number
    price: number
    notes?: string | null
    service: {
      id: string
      name: string
      description?: string | null
    } | null
  }>
  pickupRider?: {
    firstName: string
    lastName: string
    phone?: string | null
  } | null
  deliveryRider?: {
    firstName: string
    lastName: string
    phone?: string | null
  } | null
}

const CUSTOMER_CANCELABLE_STATUSES: OrderStatusValue[] = ["PAYMENT_PENDING", "CONFIRMED"]

export default function CustomerOrderDetailPage() {
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const toast = useToast()
  const [order, setOrder] = useState<OrderDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [userEmail, setUserEmail] = useState("")
  const [userName, setUserName] = useState("")

  useEffect(() => {
    setUserEmail(localStorage.getItem("userEmail") || "")
    setUserName(localStorage.getItem("userName") || "Customer")
    if (!params?.id) return
    void fetchOrder()
  }, [params?.id])

  async function fetchOrder() {
    if (!params?.id) return
    try {
      setLoading(true)
      const response = await fetch(`/api/customer/orders/${params.id}`)
      const payload = await response.json()
      if (!response.ok) throw new Error(payload?.error || "Failed to fetch order")
      setOrder(payload.order)
    } catch (error) {
      toast.error("Error", error instanceof Error ? error.message : "Failed to fetch order")
      setOrder(null)
    } finally {
      setLoading(false)
    }
  }

  async function cancelOrder() {
    if (!order) return
    try {
      setSaving(true)
      const response = await fetch(`/api/customer/orders/${order.id}/cancel`, {
        method: "POST",
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload?.error || "Unable to cancel order")
      setOrder(payload.order)
      toast.success(
        "Order Cancelled",
        order.paymentStatus === "PAID"
          ? "Your order was cancelled. A full refund has been requested and will reach you once the payment provider confirms it."
          : "Your order was cancelled successfully"
      )
    } catch (error) {
      toast.error("Error", error instanceof Error ? error.message : "Unable to cancel order")
    } finally {
      setSaving(false)
    }
  }

  async function payOrder() {
    if (!order) return
    try {
      setSaving(true)
      const outcome = await payWithRazorpay("ORDER", order.id)
      if (outcome.status === "paid") toast.success("Payment Successful", "Your order is confirmed")
      else if (outcome.status === "pending") toast.success("Payment Processing", outcome.message || "Your payment is being confirmed")
      else toast.error("Payment Not Completed", outcome.message || "You can try again")
      await fetchOrder()
    } finally {
      setSaving(false)
    }
  }

  async function reorder() {
    if (!order) return
    try {
      const response = await fetch("/api/customer/reorder", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ orderId: order.id }),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload?.error || "Failed to reorder")
      toast.success("Reorder Ready", "Items added. Continue in Book Service.")
      router.push("/book-service")
    } catch (error) {
      toast.error("Error", error instanceof Error ? error.message : "Failed to reorder")
    }
  }



  const canCancel = !!order && CUSTOMER_CANCELABLE_STATUSES.includes(order.status)

  return (
    <CustomerDashboardLayout currentPage="orders" userEmail={userEmail} userName={userName}>
      <div className="mx-auto grid max-w-4xl gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-navy">Order Details</h1>
            <p className="mt-1 text-slate-500">{order ? `#${order.orderNumber}` : "Loading order..."}</p>
          </div>
          <Link href="/customer/orders" className={buttonStyles({ variant: "secondary", size: "sm" })}>
            <ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden /> Back to Orders
          </Link>
        </div>

        {loading ? (
          <Panel title="Loading">Loading order details...</Panel>
        ) : !order ? (
          <Panel title="Not Found">Order not found.</Panel>
        ) : (
          <>
            <Panel title="Status Timeline">
              <div className="mb-4">
                <OrderStatusBadge status={order.status} label={statusLabel(order.status)} />
              </div>
              <OrderProgressStepper status={order.status} />
            </Panel>

            <Panel title="Actions">
              <div className="flex flex-wrap gap-3">
                {order.status === "PAYMENT_PENDING" && order.paymentStatus === "PENDING" ? (
                  <Button loading={saving} onClick={payOrder}>
                    {saving ? "Processing..." : "Pay now"}
                  </Button>
                ) : null}
                {canCancel ? (
                  <Button variant="danger" disabled={saving} onClick={cancelOrder}>
                    {saving ? "Cancelling..." : "Cancel Order"}
                  </Button>
                ) : null}
                <Button variant="secondary" onClick={reorder}>
                  Reorder
                </Button>
              </div>
            </Panel>

            <Panel title="Order Summary">
              <SummaryRow label="Order Number" value={order.orderNumber} />
              <SummaryRow label="Status" value={statusLabel(order.status)} />
              <SummaryRow label="Payment Status" value={order.paymentStatus} />
              <SummaryRow label="Created" value={new Date(order.createdAt).toLocaleString()} />
              <SummaryRow label="Updated" value={new Date(order.updatedAt).toLocaleString()} />
              <SummaryRow label="Pickup Date" value={order.pickupDate ? new Date(order.pickupDate).toLocaleString() : "-"} />
              <SummaryRow label="Delivery Date" value={order.deliveryDate ? new Date(order.deliveryDate).toLocaleString() : "-"} />
              <SummaryRow label="Instructions" value={order.specialInstructions || "-"} />
            </Panel>

            <Panel title="Store and Delivery">
              <SummaryRow label="Store" value={`${order.store.name}${order.store.city ? `, ${order.store.city}` : ""}`} />
              <SummaryRow label="Store Phone" value={order.store.phone || "-"} />
              <SummaryRow
                label="Address"
                value={order.address ? `${order.address.street}, ${order.address.city}, ${order.address.state} ${order.address.zipCode}` : "-"}
              />
              <SummaryRow
                label="Pickup Rider"
                value={order.pickupRider ? `${order.pickupRider.firstName} ${order.pickupRider.lastName}` : "Not assigned"}
              />
              <SummaryRow
                label="Delivery Rider"
                value={order.deliveryRider ? `${order.deliveryRider.firstName} ${order.deliveryRider.lastName}` : "Not assigned"}
              />
            </Panel>

            <Panel title="Items and Totals">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-b border-border">
                      <Th>Service</Th>
                      <Th>Qty</Th>
                      <Th>Unit Price</Th>
                      <Th>Line Total</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.items.map((item) => (
                      <tr key={item.id} className="border-b border-slate-100">
                        <Td>{item.service?.name || "Unknown Service"}</Td>
                        <Td>{itemQtyText(item as any)}</Td>
                        <Td>INR {Number(item.price).toLocaleString("en-IN")}</Td>
                        <Td>INR {itemLineTotal(item as any).toLocaleString("en-IN")}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <OrderTotals order={order} />
            </Panel>
          </>
        )}
      </div>
    </CustomerDashboardLayout>
  )
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="mb-3 text-base font-semibold text-navy">{title}</h2>
      {children}
    </Card>
  )
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="mb-1.5 grid gap-0.5 sm:grid-cols-[160px_1fr] sm:gap-2">
      <strong className="text-sm font-medium text-slate-600">{label}</strong>
      <span className="text-sm text-navy">{value}</span>
    </div>
  )
}

function Th({ children }: { children: ReactNode }) {
  return <th className="p-2 text-left text-xs font-medium text-slate-500">{children}</th>
}

function Td({ children }: { children: ReactNode }) {
  return <td className="p-2 text-sm text-navy">{children}</td>
}
