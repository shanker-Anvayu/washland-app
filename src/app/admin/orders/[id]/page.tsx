"use client"

import Link from "next/link"
import { useEffect, useState, type ReactNode } from "react"
import { useParams, useRouter } from "next/navigation"
import StoreAdminLayout from "@/components/StoreAdminLayout"
import { useToast } from "@/components/ToastProvider"
import OrderTimeline from "@/components/orders/OrderTimeline"
import OrderTotals from "@/components/orders/OrderTotals"
import OrderShareActions from "@/components/orders/OrderShareActions"
import { billFromOrderJson, itemLineTotal, itemQtyText } from "@/lib/walk-in"
import { tagSourceFromOrderItems } from "@/lib/garment-tags"
import {
  getAllowedTransitions,
  statusLabel,
  type OrderStatusValue,
} from "@/lib/orderStatus"

interface OrderDetail {
  invoiceUrl?: string | null
  id: string
  orderNumber: string
  status: OrderStatusValue
  paymentStatus: string
  totalAmount: number
  // Saved monetary fields (Prisma Decimals arrive as strings)
  subtotal?: number | string | null
  discount?: number | string | null
  tax?: number | string | null
  couponRedemption?: { codeSnapshot: string; status: "ACTIVE" | "RELEASED"; discountAmount: number | string } | null
  createdAt: string
  updatedAt: string
  pickupDate?: string | null
  deliveryDate?: string | null
  pickupTime?: string | null
  deliveryTime?: string | null
  paymentMethod?: string | null
  specialInstructions?: string | null
  user: {
    id: string
    firstName: string
    lastName: string
    email?: string | null
    phone?: string | null
  } | null
  store: {
    id: string
    name: string
    phone?: string | null
    city?: string
    state?: string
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
    lineTotal?: number | string | null
    uom?: string | null
    measure?: number | string | null
    noOfClothes?: number | null
    remark?: string | null
    service: {
      id: string
      name: string
      category?: string | null
      posCategory?: string | null
    } | null
  }>
  pickupRider?: {
    id: string
    firstName: string
    lastName: string
    phone?: string | null
  } | null
  deliveryRider?: {
    id: string
    firstName: string
    lastName: string
    phone?: string | null
  } | null
  latestRiderUpdate?: {
    id: string
    description: string
    createdAt: string
    user?: {
      id: string
      firstName: string
      lastName: string
    } | null
  } | null
}

export default function StoreAdminOrderDetailPage() {
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const toast = useToast()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [order, setOrder] = useState<OrderDetail | null>(null)
  const [userRole, setUserRole] = useState("")
  const [userEmail, setUserEmail] = useState("")
  const [userName, setUserName] = useState("Store Admin")
  const [storeName, setStoreName] = useState("")
  const [nextStatus, setNextStatus] = useState<OrderStatusValue | "">("")
  const [note, setNote] = useState("")

  useEffect(() => {
    const role = localStorage.getItem("userRole")
    const email = localStorage.getItem("userEmail")
    const store = localStorage.getItem("storeName")
    const name = localStorage.getItem("userName")

    if (role !== "STORE_ADMIN" && role !== "store-admin") {
      router.push("/admin/login")
      return
    }

    setUserRole(role || "")
    setUserEmail(email || "")
    setStoreName(store || "")
    if (name) setUserName(name)
    void fetchOrder(email || "", role || "")

    const pollingInterval = window.setInterval(() => {
      void fetchOrder(email || "", role || "")
    }, 15000)

    return () => {
      window.clearInterval(pollingInterval)
    }
  }, [params?.id, router])

  async function fetchOrder(email: string, role: string) {
    if (!params?.id) return
    try {
      setLoading(true)
      const response = await fetch(`/api/admin/orders/${params.id}`, {
        headers: {
        },
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload?.error || "Failed to fetch order")
      setOrder(payload.order)
      setNextStatus(payload.order.status)
    } catch (error) {
      toast.error("Error", error instanceof Error ? error.message : "Failed to fetch order")
      setOrder(null)
    } finally {
      setLoading(false)
    }
  }

  async function updateStatus() {
    if (!order || !nextStatus) return
    try {
      setSaving(true)
      const response = await fetch(`/api/admin/orders/${order.id}/status`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          status: nextStatus,
          note,
        }),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload?.error || "Failed to update status")
      setOrder((prev) => ({ ...payload.order, invoiceUrl: payload.order?.invoiceUrl ?? prev?.invoiceUrl ?? null }))
      setNextStatus(payload.order.status)
      setNote("")
      toast.success("Updated", `Order moved to ${statusLabel(payload.order.status)}`)
    } catch (error) {
      toast.error("Error", error instanceof Error ? error.message : "Failed to update status")
    } finally {
      setSaving(false)
    }
  }

  function handleSignOut() {
    localStorage.removeItem("userRole")
    localStorage.removeItem("storeId")
    localStorage.removeItem("userEmail")
    localStorage.removeItem("userId")
    window.dispatchEvent(new CustomEvent("auth:session", { detail: null }))
    router.push("/")
  }


  const allowedStatuses = order ? getAllowedTransitions(order.status) : []

  return (
    <StoreAdminLayout
      userRole={userRole}
      userName={userName}
      userEmail={userEmail}
      storeName={storeName}
      onSignOut={handleSignOut}
    >
      <div style={{ maxWidth: "1050px", margin: "0 auto", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "1rem" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem 1rem", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h1 style={{ margin: 0, color: "#111827" }}>Order Details</h1>
            <p style={{ margin: "0.25rem 0 0", color: "#64748b" }}>
              {order ? `#${order.orderNumber}` : "Loading order..."}
            </p>
          </div>
          <Link href="/admin/orders" style={{ color: "#2563eb", textDecoration: "none", fontWeight: 600 }}>
            Back to Orders
          </Link>
        </div>

        {loading ? (
          <Panel title="Loading">Loading order details...</Panel>
        ) : !order ? (
          <Panel title="Missing">Order not found.</Panel>
        ) : (
          <>
            <Panel title="Status Timeline">
              <OrderTimeline status={order.status} />
            </Panel>

            <Panel title="Store Admin Actions">
              <div className="order-actions-grid" style={{ display: "grid", gap: "0.75rem" }}>
                <select
                  value={nextStatus}
                  onChange={(event) => setNextStatus(event.target.value as OrderStatusValue)}
                  style={{ padding: "0.5rem", border: "1px solid #d1d5db", borderRadius: "6px" }}
                >
                  <option value={order.status}>{statusLabel(order.status)}</option>
                  {allowedStatuses.map((status) => (
                    <option key={status} value={status}>
                      {statusLabel(status)}
                    </option>
                  ))}
                </select>
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Internal note (optional)"
                  style={{ padding: "0.5rem", border: "1px solid #d1d5db", borderRadius: "6px" }}
                />
                <button
                  onClick={updateStatus}
                  disabled={saving || !nextStatus}
                  style={{
                    padding: "0.5rem 0.9rem",
                    border: "none",
                    borderRadius: "6px",
                    background: "#2563eb",
                    color: "white",
                    cursor: saving ? "not-allowed" : "pointer",
                  }}
                >
                  {saving ? "Saving..." : "Update"}
                </button>
              </div>
              <div style={{ marginTop: "0.75rem", display: "flex", gap: "0.75rem" }}>
                <Link href={`/admin/riders/assign?orderId=${order.id}`} style={{ color: "#2563eb", textDecoration: "none" }}>
                  Assign Rider
                </Link>
              </div>
            </Panel>

            <Panel title="Order Summary">
              <SummaryRow label="Order Number" value={order.orderNumber} />
              <SummaryRow label="Status" value={statusLabel(order.status)} />
              <SummaryRow label="Payment Status" value={order.paymentStatus + (order.paymentMethod ? ` (${order.paymentMethod})` : "")} />
              {order.pickupDate && <SummaryRow label="Pickup" value={`${new Date(order.pickupDate).toLocaleDateString("en-IN")}${order.pickupTime ? `, ${order.pickupTime}` : ""}`} />}
              {order.deliveryDate && <SummaryRow label="Delivery" value={`${new Date(order.deliveryDate).toLocaleDateString("en-IN")}${order.deliveryTime ? `, ${order.deliveryTime}` : ""}`} />}
              <SummaryRow label="Created" value={new Date(order.createdAt).toLocaleString()} />
              <SummaryRow label="Updated" value={new Date(order.updatedAt).toLocaleString()} />
            </Panel>

            <Panel title="Customer and Address">
              <SummaryRow
                label="Customer"
                value={order.user ? `${order.user.firstName} ${order.user.lastName}` : "Guest"}
              />
              <SummaryRow label="Email" value={order.user?.email || "-"} />
              <SummaryRow label="Phone" value={order.user?.phone || "-"} />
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
              <SummaryRow
                label="Latest Rider Update"
                value={order.latestRiderUpdate ? `${order.latestRiderUpdate.description} (${new Date(order.latestRiderUpdate.createdAt).toLocaleString()})` : "No rider updates yet"}
              />
            </Panel>

            <Panel title="Share Bill & Garment Tags">
              <OrderShareActions bill={billFromOrderJson(order)} tagSource={tagSourceFromOrderItems(order.items)} />
            </Panel>

            <Panel title="Items and Totals">
              <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", minWidth: "420px", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid #e2e8f0" }}>
                    <Th>Service</Th>
                    <Th>Qty</Th>
                    <Th>Unit Price</Th>
                    <Th>Line Total</Th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item) => (
                    <tr key={item.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                      <Td>{item.service?.name || "Unknown Service"}</Td>
                      <Td>{itemQtyText(item)}</Td>
                      <Td>INR {Number(item.price).toLocaleString("en-IN")}</Td>
                      <Td>INR {itemLineTotal(item).toLocaleString("en-IN")}</Td>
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
    </StoreAdminLayout>
  )
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={{ background: "white", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "1rem" }}>
      <h2 style={{ marginTop: 0, marginBottom: "0.8rem", fontSize: "1rem", color: "#0f172a" }}>{title}</h2>
      {children}
    </section>
  )
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="order-summary-row" style={{ display: "grid", gridTemplateColumns: "160px minmax(0, 1fr)", gap: "0.5rem", marginBottom: "0.4rem" }}>
      <strong style={{ color: "#334155" }}>{label}</strong>
      <span style={{ color: "#0f172a", overflowWrap: "anywhere" }}>{value}</span>
    </div>
  )
}

function Th({ children }: { children: ReactNode }) {
  return <th style={{ textAlign: "left", padding: "0.5rem", fontSize: "0.8rem", color: "#64748b" }}>{children}</th>
}

function Td({ children }: { children: ReactNode }) {
  return <td style={{ padding: "0.5rem", fontSize: "0.9rem", color: "#0f172a" }}>{children}</td>
}
