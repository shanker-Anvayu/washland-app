"use client"

import { useState, type ReactNode } from "react"
import { ChevronDown, Loader2 } from "lucide-react"
import { Badge, Card, cn, type BadgeTone } from "@/components/ui"
import { MiniDrum } from "@/components/ui/WashingMachineHero"

export function statusTone(status: string): BadgeTone {
  switch (status) {
    case "PAYMENT_PENDING":
    case "PENDING":
    case "READY_FOR_PICKUP":
      return "warning"
    case "CONFIRMED":
    case "IN_PROGRESS":
      return "primary"
    case "DELIVERED":
    case "COMPLETED":
      return "success"
    case "CANCELLED":
      return "danger"
    default:
      return "neutral"
  }
}

export function OrderStatusBadge({ status, label }: { status: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {status === "IN_PROGRESS" && <MiniDrum size={24} active />}
      <Badge tone={statusTone(status)}>{label}</Badge>
    </span>
  )
}

export function LoadingBlock({ label }: { label: string }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-500" role="status">
      <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden />
      <p className="text-sm">{label}</p>
    </div>
  )
}

export function PageHeader({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold text-navy sm:text-3xl">{title}</h1>
        <p className="mt-1 text-slate-500">{description}</p>
      </div>
      {action}
    </div>
  )
}

export interface CardOrderItem {
  id: string
  quantity: number
  price: number
  service: { name: string; description?: string }
  notes?: string
}

export interface CardOrder {
  id: string
  orderNumber: string
  status: string
  totalAmount: number
  createdAt: string
  itemsCount: number
  items: CardOrderItem[]
  store: { name: string; city: string }
  paymentStatus: string
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <span className="text-slate-500">{label}: </span>
      <span className="text-navy">{children}</span>
    </div>
  )
}

interface ExpandableOrderCardProps {
  order: CardOrder
  statusText: string
  /** Label + value for the 4th summary cell (Date / Ordered / Completed). */
  dateLabel: string
  dateValue: string
  description?: string
  /** Rows shown in expanded "Order Details", after Payment Status. */
  detailRows: Array<{ label: string; value: string }>
  actions?: ReactNode
  progress?: ReactNode
}

export function ExpandableOrderCard({ order, statusText, dateLabel, dateValue, description, detailRows, actions, progress }: ExpandableOrderCardProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const panelId = `order-details-${order.id}`

  return (
    <Card data-order-card>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h3 className="text-lg font-semibold text-navy">{order.orderNumber}</h3>
            <OrderStatusBadge status={order.status} label={statusText} />
          </div>
          {description && <p className="mb-3 text-sm text-slate-500">{description}</p>}
          <div className="grid gap-2 text-sm text-slate-600 sm:grid-cols-2">
            <p><strong className="font-medium text-navy">Store:</strong> {order.store.name}, {order.store.city}</p>
            <p><strong className="font-medium text-navy">Items:</strong> {order.itemsCount} items</p>
            <p><strong className="font-medium text-navy">Total:</strong> ₹{order.totalAmount}</p>
            <p><strong className="font-medium text-navy">{dateLabel}:</strong> {dateValue}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            aria-expanded={isExpanded}
            aria-controls={panelId}
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-3 text-sm font-medium text-slate-600 hover:bg-background"
          >
            {isExpanded ? "Less" : "More"}
            <ChevronDown className={cn("h-4 w-4 transition-transform", isExpanded && "rotate-180")} aria-hidden />
          </button>
        </div>
      </div>

      {progress && <div className="mt-5 border-t border-border pt-5">{progress}</div>}

      {isExpanded && (
        <div id={panelId} className="mt-4 grid gap-6 border-t border-border pt-4 md:grid-cols-2">
          <div>
            <h4 className="mb-2 text-sm font-semibold text-navy">Items ({order.items.length})</h4>
            <div className="flex flex-col gap-2">
              {order.items.map((item) => (
                <div key={item.id} className="flex justify-between gap-3 rounded-lg bg-background p-2.5 text-sm">
                  <div>
                    <span>{item.quantity}x {item.service.name}</span>
                    {item.notes && <div className="text-xs text-slate-500">Note: {item.notes}</div>}
                  </div>
                  <span>₹{item.price}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h4 className="mb-2 text-sm font-semibold text-navy">Order Details</h4>
            <div className="flex flex-col gap-2 text-sm">
              <div>
                <span className="text-slate-500">Payment Status: </span>
                <Badge tone={order.paymentStatus === "PAID" ? "success" : "warning"}>
                  {order.paymentStatus === "PAID" ? "Paid" : "Pending"}
                </Badge>
              </div>
              {detailRows.map((r) => (
                <DetailRow key={r.label} label={r.label}>{r.value}</DetailRow>
              ))}
            </div>
          </div>
        </div>
      )}
    </Card>
  )
}
