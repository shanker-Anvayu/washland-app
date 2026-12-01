"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { CreditCard } from "lucide-react"
import CustomerDashboardLayout from "@/components/CustomerDashboardLayout"
import { useToast } from "@/components/ToastProvider"
import { payWithRazorpay } from "@/lib/payments/client"
import { Badge, Button, Card, EmptyState, Modal, buttonStyles, type BadgeTone } from "@/components/ui"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"

type Subscription = {
  id: string
  status: "ACTIVE" | "PAYMENT_PENDING" | "PAUSED" | "CANCELLED" | "EXPIRED"
  startAt: string
  endAt: string | null
  renewAt: string | null
  autoRenew: boolean
  plan: {
    id: string
    name: string
    description: string | null
    planType: string
    billingCycle: string
    price: number
    currency: string
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    benefitsJson: any
  } | null
  store: {
    id: string
    name: string
    city?: string
    state?: string
  } | null
}

export default function CustomerSubscriptionsPage() {
  const toast = useToast()
  const pageRef = useRef<HTMLDivElement>(null)
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [userEmail, setUserEmail] = useState("")
  const [userName, setUserName] = useState("")
  const [processingId, setProcessingId] = useState<string | null>(null)
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null)

  useEffect(() => {
    setUserEmail(localStorage.getItem("userEmail") || "")
    setUserName(localStorage.getItem("userName") || "Customer")
    void fetchSubscriptions()
  }, [])

  useGSAP(
    () => {
      if (loading) return
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap.from("[data-anim]", { y: 14, opacity: 0, duration: 0.4, stagger: 0.08, ease: "power2.out", clearProps: "all" })
      })
      return () => mm.revert()
    },
    { scope: pageRef, dependencies: [loading, subscriptions.length] }
  )

  const fetchSubscriptions = async () => {
    try {
      setLoading(true)
      setError(null)
      const response = await fetch("/api/customer/subscriptions")
      const data = await response.json()
      if (!response.ok) {
        if (response.status === 401) {
          setError("Please sign in again to view subscriptions.")
          toast.error("Subscriptions", "Please sign in again to view subscriptions.")
          return
        }
        setError(data.error || "Failed to load subscriptions")
        toast.error("Subscriptions", data.error || "Failed to load subscriptions")
        return
      }

      setSubscriptions(Array.isArray(data?.data?.subscriptions) ? data.data.subscriptions : [])
    } catch (requestError) {
      console.error("Error loading subscriptions:", requestError)
      setError("Failed to load subscriptions")
      toast.error("Subscriptions", "Failed to load subscriptions")
    } finally {
      setLoading(false)
    }
  }

  const paySubscription = async (id: string) => {
    try {
      setProcessingId(id)
      const outcome = await payWithRazorpay("SUBSCRIPTION", id)
      if (outcome.status === "paid") toast.success("Subscriptions", "Payment successful. Your plan is active.")
      else if (outcome.status === "pending") toast.success("Subscriptions", outcome.message || "Payment is being confirmed.")
      else toast.error("Subscriptions", outcome.message || "Payment not completed.")
      await fetchSubscriptions()
    } finally {
      setProcessingId(null)
    }
  }

  // Confirmation is handled by the Modal below; this runs only once the customer confirms.
  const cancelSubscription = async (id: string) => {
    try {
      setProcessingId(id)
      const response = await fetch(`/api/customer/subscriptions/${id}/cancel`, {
        method: "POST",
      })
      const data = await response.json()
      if (!response.ok) {
        setError(data.error || "Failed to cancel subscription")
        toast.error("Subscriptions", data.error || "Failed to cancel subscription")
        return
      }

      setSubscriptions((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                status: "CANCELLED",
                autoRenew: false,
                endAt: new Date().toISOString(),
              }
            : item
        )
      )
      toast.success("Subscriptions", "Subscription cancelled")
    } catch (requestError) {
      console.error("Error cancelling subscription:", requestError)
      setError("Failed to cancel subscription")
      toast.error("Subscriptions", "Failed to cancel subscription")
    } finally {
      setProcessingId(null)
    }
  }

  const confirmCancel = () => {
    const id = confirmCancelId
    setConfirmCancelId(null)
    if (id) void cancelSubscription(id)
  }

  return (
    <CustomerDashboardLayout currentPage="subscriptions" userEmail={userEmail} userName={userName}>
      <div ref={pageRef} className="mx-auto max-w-5xl">
        <div data-anim className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-navy sm:text-3xl">My Subscriptions</h1>
            <p className="mt-1 text-sm text-slate-500">Track plan status, renewals, and cancellations.</p>
          </div>
          <Link href="/pricing" className={buttonStyles({ variant: "primary" })}>
            Browse Plans
          </Link>
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-danger">
            {error}
          </div>
        )}

        {loading ? (
          <Card className="py-10 text-center text-slate-500" role="status">Loading subscriptions...</Card>
        ) : subscriptions.length === 0 ? (
          <EmptyState
            title="You do not have any subscriptions yet."
            icon={<CreditCard className="h-6 w-6" />}
            action={
              <Link href="/pricing" className={buttonStyles({ variant: "primary" })}>
                Browse Plans
              </Link>
            }
          />
        ) : (
          <div className="grid gap-4">
            {subscriptions.map((subscription) => {
              const benefits = Array.isArray(subscription.plan?.benefitsJson) ? subscription.plan?.benefitsJson : []

              const canCancel = subscription.status === "ACTIVE" || subscription.status === "PAYMENT_PENDING"
              const busy = processingId === subscription.id

              return (
                <Card key={subscription.id} data-anim>
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h2 className="text-lg font-semibold text-navy">{subscription.plan?.name || "Plan"}</h2>
                      <p className="mt-1 text-sm text-slate-500">{subscription.plan?.description || "No description"}</p>
                    </div>
                    <Badge tone={statusTone(subscription.status)}>{labelize(subscription.status)}</Badge>
                  </div>

                  <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                    <Detail label="Price">
                      {subscription.plan ? `${subscription.plan.currency} ${subscription.plan.price.toFixed(2)}` : "-"}
                    </Detail>
                    <Detail label="Cycle">{labelize(subscription.plan?.billingCycle || "-")}</Detail>
                    <Detail label="Store">
                      {subscription.store
                        ? `${subscription.store.name}${subscription.store.city ? ` (${subscription.store.city})` : ""}`
                        : "Unassigned"}
                    </Detail>
                    <Detail label="Auto Renew">{subscription.autoRenew ? "Enabled" : "Disabled"}</Detail>
                    <Detail label="Start">{new Date(subscription.startAt).toLocaleDateString()}</Detail>
                    <Detail label="Renew">
                      {subscription.renewAt ? new Date(subscription.renewAt).toLocaleDateString() : "-"}
                    </Detail>
                  </dl>

                  {benefits.length > 0 && (
                    <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-700">
                      {benefits.map((benefit: string, index: number) => (
                        <li key={`${subscription.id}-benefit-${index}`}>{benefit}</li>
                      ))}
                    </ul>
                  )}

                  {canCancel && (
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
                      {subscription.status === "PAYMENT_PENDING" && (
                        <Button onClick={() => paySubscription(subscription.id)} loading={busy}>
                          {busy ? "Processing..." : "Pay now"}
                        </Button>
                      )}
                      <Button variant="danger" onClick={() => setConfirmCancelId(subscription.id)} loading={busy}>
                        {busy ? "Cancelling..." : "Cancel Subscription"}
                      </Button>
                    </div>
                  )}
                </Card>
              )
            })}
          </div>
        )}
      </div>

      <Modal
        open={confirmCancelId !== null}
        onClose={() => setConfirmCancelId(null)}
        title="Cancel this subscription?"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmCancelId(null)}>
              Keep Subscription
            </Button>
            <Button variant="danger" onClick={confirmCancel}>
              Cancel Subscription
            </Button>
          </>
        }
      />
    </CustomerDashboardLayout>
  )
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-navy">{children}</dd>
    </div>
  )
}

function labelize(value: string) {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ")
}

function statusTone(status: Subscription["status"]): BadgeTone {
  if (status === "ACTIVE") return "success"
  if (status === "PAYMENT_PENDING") return "warning"
  if (status === "CANCELLED") return "danger"
  if (status === "EXPIRED") return "neutral"
  return "primary"
}
