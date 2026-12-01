"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Shirt, BedDouble, Footprints, ShoppingBag, Zap, Check, Phone, ChevronDown } from "lucide-react"
import { useToast } from "@/components/ToastProvider"
import { payWithRazorpay } from "@/lib/payments/client"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { Button, cn } from "@/components/ui"
import SectionHeader from "@/components/home/fx/SectionHeader"
import TiltCard from "@/components/home/fx/TiltCard"

type Service = {
  id: string
  title: string
  description?: string
  price: number
  unit?: string
  category?: string
}

type ServiceIconKind = "shirt" | "linen" | "shoe" | "bag" | "express"

const ICONS = { shirt: Shirt, linen: BedDouble, shoe: Footprints, bag: ShoppingBag, express: Zap }

type Store = {
  id: string
  name: string
  city?: string
  state?: string
}

type Plan = {
  id: string
  name: string
  description: string | null
  planType: string
  billingCycle: string
  price: number
  currency: string
  benefitsJson: any
  isActive: boolean
  storeId: string | null
  store: Store | null
}

function detectServiceIcon(name: string, description: string): ServiceIconKind {
  const tokens = `${name} ${description}`.toLowerCase()

  if (tokens.includes("shoe") || tokens.includes("sneaker")) return "shoe"
  if (tokens.includes("bag") || tokens.includes("handbag") || tokens.includes("leather")) return "bag"
  if (
    tokens.includes("bed") ||
    tokens.includes("linen") ||
    tokens.includes("blanket") ||
    tokens.includes("comforter") ||
    tokens.includes("pillow") ||
    tokens.includes("curtain") ||
    tokens.includes("sofa")
  ) {
    return "linen"
  }
  if (tokens.includes("express") || tokens.includes("same day") || tokens.includes("steam")) return "express"
  return "shirt"
}

export default function PricingPage() {
  const router = useRouter()
  const toast = useToast()
  const [services, setServices] = useState<Service[]>([])
  const [plans, setPlans] = useState<Plan[]>([])
  const [stores, setStores] = useState<Store[]>([])
  const [selectedStoreId, setSelectedStoreId] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [buyingPlanId, setBuyingPlanId] = useState<string | null>(null)
  const [activeCategory, setActiveCategory] = useState("all")
  const containerRef = useRef<HTMLElement>(null)
  const headerAnimated = useRef(false)

  useEffect(() => {
    let mounted = true
    const loadData = async () => {
      setLoading(true)
      setError(null)
      try {
        const [servicesRes, plansRes, storesRes] = await Promise.all([
          fetch("/api/pricing"),
          fetch("/api/plans"),
          fetch("/api/public/stores"),
        ])

        const servicesData = servicesRes.ok ? await servicesRes.json() : { data: [] }
        const plansData = plansRes.ok ? await plansRes.json() : { data: { plans: [] } }
        const storesData = storesRes.ok ? await storesRes.json() : []

        if (!mounted) return

        setServices(Array.isArray(servicesData?.data) ? servicesData.data : [])
        setPlans(Array.isArray(plansData?.data?.plans) ? plansData.data.plans : [])
        const normalizedStores = Array.isArray(storesData) ? storesData : []
        setStores(normalizedStores)
        if (normalizedStores.length > 0) {
          setSelectedStoreId(normalizedStores[0].id)
        }
      } catch (fetchError) {
        if (!mounted) return
        const message = String(fetchError)
        setError(message)
        toast.error("Pricing", "Failed to load pricing and plans")
      } finally {
        if (mounted) setLoading(false)
      }
    }

    void loadData()

    return () => {
      mounted = false
    }
  }, [])

  const hasGlobalPlans = useMemo(() => plans.some((plan) => !plan.storeId), [plans])

  // Categories are only shown when the pricing data actually carries them.
  const categories = useMemo(() => {
    const values = new Set<string>()
    services.forEach((s) => {
      const c = s.category?.trim()
      if (c) values.add(c)
    })
    return Array.from(values)
  }, [services])

  const visibleServices = useMemo(() => {
    if (activeCategory === "all") return services
    return services.filter((s) => (s.category || "").trim() === activeCategory)
  }, [services, activeCategory])

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        if (!headerAnimated.current) {
          headerAnimated.current = true
          gsap.from(".js-head > *", { opacity: 0, y: 16, duration: 0.6, stagger: 0.1, ease: "power2.out", clearProps: "all" })
        }
        gsap.from(".js-plan-card", { opacity: 0, y: 50, rotationX: -18, transformPerspective: 900, transformOrigin: "50% 100%", duration: 0.8, stagger: 0.1, ease: "power3.out", clearProps: "transform,opacity" })
        gsap.from(".js-price-card", { opacity: 0, y: 40, rotationX: -18, transformPerspective: 900, transformOrigin: "50% 100%", duration: 0.6, stagger: { amount: 0.5, from: "start", grid: "auto" }, ease: "power3.out", clearProps: "transform,opacity" })
      })
      return () => mm.revert()
    },
    { scope: containerRef, dependencies: [loading, error, activeCategory], revertOnUpdate: true }
  )

  const buyPlan = async (plan: Plan) => {
    const resolvedStoreId = plan.storeId || selectedStoreId
    if (!resolvedStoreId) {
      setError("Please select a store before buying a plan.")
      toast.error("Plans", "Please select a store before buying a plan.")
      return
    }

    try {
      setBuyingPlanId(plan.id)
      setError(null)
      const response = await fetch("/api/customer/subscriptions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          planId: plan.id,
          storeId: resolvedStoreId,
          activateNow: false,
        }),
      })

      const data = await response.json()
      if (!response.ok) {
        if (response.status === 401) {
          toast.error("Plans", "Sign in to buy a plan.")
          router.push("/auth/signin")
          return
        }
        setError(data.error || "Failed to start subscription")
        toast.error("Plans", data.error || "Failed to start subscription")
        return
      }

      // Paid plans activate only after a verified payment.
      if (data.data?.paymentRequired && data.data?.subscription?.id) {
        const outcome = await payWithRazorpay("SUBSCRIPTION", data.data.subscription.id)
        if (outcome.status === "paid") toast.success("Plans", "Payment successful. Your plan is active.")
        else if (outcome.status === "pending") toast.success("Plans", outcome.message || "Payment is being confirmed.")
        else toast.error("Plans", `${outcome.message || "Payment not completed."} You can pay from My Subscriptions.`)
      } else {
        toast.success("Plans", "Subscription created. Continue in subscriptions.")
      }
      router.push("/customer/subscriptions")
    } catch (purchaseError) {
      console.error("Error purchasing plan:", purchaseError)
      setError("Failed to start subscription")
      toast.error("Plans", "Failed to start subscription")
    } finally {
      setBuyingPlanId(null)
    }
  }

  if (loading) {
    return <main className="-mt-[4.5rem] min-h-[70vh] bg-[#060B14] px-4 pb-24 pt-40 text-center text-slate-400">Loading pricing...</main>
  }

  if (error) {
    return <main className="-mt-[4.5rem] min-h-[70vh] bg-[#060B14] px-4 pb-24 pt-40 text-center text-rose-400">Error: {error}</main>
  }

  const inrFormatter = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  })

  return (
    <main ref={containerRef} className="relative -mt-[4.5rem] min-h-screen overflow-hidden bg-[#060B14] px-4 pb-14 pt-[7.5rem] text-white sm:px-6 lg:px-8">
      <div aria-hidden className="pointer-events-none absolute -left-40 top-0 h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(closest-side,rgba(2,132,199,0.28),transparent)]" />
      <div aria-hidden className="pointer-events-none absolute -right-32 top-[40rem] h-[30rem] w-[30rem] rounded-full bg-[radial-gradient(closest-side,rgba(56,189,248,0.16),transparent)]" />

      <div className="relative mx-auto max-w-7xl space-y-20">
        <section>
          <div className="js-head mx-auto mb-10 max-w-2xl text-center">
            <p className="font-mono text-xs tracking-[0.3em] text-sky-300">PLANS / SUBSCRIPTIONS</p>
            <h1 className="mt-3 text-4xl font-black tracking-[-0.04em] text-white sm:text-6xl">Subscription Plans</h1>
            <p className="mt-3 text-lg text-slate-400">
              Choose a plan and start with flexible, recurring laundry coverage.
            </p>
            <a
              href="tel:+919888477748"
              className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-sky-400/25 bg-sky-500/10 px-4 py-1.5 text-sm font-medium text-sky-200 transition-colors hover:bg-sky-500/20 focus-visible:outline-2 focus-visible:outline-sky-300"
            >
              <Phone className="h-4 w-4" aria-hidden /> Questions? Call +91 98884 77748
            </a>
          </div>

          {hasGlobalPlans && (
            <div className="mx-auto mb-8 max-w-lg">
              <label htmlFor="pricing-store" className="mb-1.5 block text-sm font-medium text-slate-200">
                Select Store for Global Plans
              </label>
              <div className="relative">
                <select
                  id="pricing-store"
                  value={selectedStoreId}
                  onChange={(e) => setSelectedStoreId(e.target.value)}
                  className="block h-11 w-full appearance-none rounded-xl border border-sky-400/25 bg-[#0B1528] px-4 pr-10 text-sm text-white focus:border-sky-400/60 focus:outline-none focus:ring-2 focus:ring-sky-400/30"
                >
                  <option value="">Choose store</option>
                  {stores.map((store) => (
                    <option key={store.id} value={store.id}>
                      {store.name}
                      {store.city ? ` (${store.city}${store.state ? `, ${store.state}` : ""})` : ""}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-sky-300/70" aria-hidden />
              </div>
            </div>
          )}

          {plans.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-sky-400/25 bg-[#0B1528]/90 px-6 py-14 text-center">
              <h3 className="text-lg font-semibold text-white">No active subscription plans yet.</h3>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {plans.map((plan) => {
                const planFormatter = new Intl.NumberFormat("en-US", {
                  style: "currency",
                  currency: plan.currency || "INR",
                  maximumFractionDigits: 2,
                })
                const benefits = Array.isArray(plan.benefitsJson) ? plan.benefitsJson : []
                const scopeLabel = plan.store
                  ? `${plan.store.name}${plan.store.city ? ` (${plan.store.city})` : ""}`
                  : "Global plan"

                return (
                  <div key={plan.id} className="js-plan-card">
                    <TiltCard as="div" tilt={6} className="flex h-full flex-col gap-3 p-6">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-xl font-semibold tracking-tight text-white">{plan.name}</h3>
                        <span className="rounded-full border border-sky-400/30 bg-sky-500/15 px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-sky-200">
                          {labelize(plan.planType)}
                        </span>
                      </div>
                      <p className="min-h-9 text-sm text-slate-400">{plan.description || "No description"}</p>
                      <div className="text-3xl font-black tabular-nums tracking-tight text-white">
                        {planFormatter.format(plan.price)}
                        <span className="ml-1.5 text-sm font-medium text-slate-400">/ {labelize(plan.billingCycle)}</span>
                      </div>
                      <div className="text-sm text-slate-400">Scope: {scopeLabel}</div>
                      {benefits.length > 0 && (
                        <ul className="space-y-2 text-sm text-slate-200">
                          {benefits.slice(0, 4).map((benefit: string, index: number) => (
                            <li key={`${plan.id}-benefit-${index}`} className="flex items-start gap-2.5">
                              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-400/15 text-sky-300" aria-hidden>
                                <Check className="h-3 w-3" strokeWidth={3} />
                              </span>
                              <span>{benefit}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      <Button
                        className="mt-auto w-full shadow-[0_10px_40px_-10px_rgba(2,132,199,0.9)]"
                        onClick={() => buyPlan(plan)}
                        disabled={buyingPlanId === plan.id}
                      >
                        {buyingPlanId === plan.id ? "Starting..." : "Buy Plan"}
                      </Button>
                    </TiltCard>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section>
          <SectionHeader
            id="service-pricing-heading"
            eyebrow="SERVICES / PRICING"
            lines={["Service Pricing"]}
            sub="Transparent per-item rates for one-off service requests."
            align="center"
            className="mb-10 [&_.sh-sub]:mx-auto"
          />

          {categories.length > 0 && (
            <div role="tablist" aria-label="Service categories" className="mb-8 flex flex-wrap justify-center gap-2">
              {["all", ...categories].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={activeCategory === cat}
                  onClick={() => setActiveCategory(cat)}
                  className={cn(
                    "cursor-pointer rounded-full border px-4 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300",
                    activeCategory === cat
                      ? "border-sky-300 bg-primary text-white"
                      : "border-white/25 bg-white/10 text-white hover:bg-white/20"
                  )}
                >
                  {cat === "all" ? "All" : cat}
                </button>
              ))}
            </div>
          )}

          {visibleServices.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-sky-400/25 bg-[#0B1528]/90 px-6 py-14 text-center">
              <h3 className="text-lg font-semibold text-white">No services in this category.</h3>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleServices.map((service) => {
                const Icon = ICONS[detectServiceIcon(service.title, service.description || "")]
                return (
                  <div key={service.id} className="js-price-card">
                    <TiltCard as="div" tilt={7} className="group flex h-full flex-col overflow-hidden p-6">
                      <span
                        aria-hidden
                        className="pointer-events-none absolute inset-y-0 -left-1/3 z-20 w-1/4 -skew-x-12 bg-gradient-to-r from-transparent via-white/20 to-transparent opacity-0 transition-[translate,opacity] duration-700 ease-out group-hover:translate-x-[550%] group-hover:opacity-100 motion-reduce:hidden"
                      />
                      <span className="relative flex h-[4.5rem] w-[4.5rem] items-center justify-center" aria-hidden>
                        <span className="absolute inset-0 rounded-full border border-white/20 bg-[radial-gradient(circle_at_30%_22%,rgba(255,255,255,0.38),rgba(56,189,248,0.2)_45%,rgba(2,132,199,0.08)_75%)] shadow-[0_0_34px_-4px_rgba(56,189,248,0.7),inset_0_1px_0_rgba(255,255,255,0.4)] backdrop-blur-md" />
                        <Icon className="relative h-8 w-8 text-sky-200 drop-shadow-[0_0_12px_rgba(125,211,252,0.95)]" strokeWidth={1.5} />
                      </span>
                      <h3 className="mt-5 text-xl font-semibold leading-tight tracking-tight text-white">{service.title}</h3>
                      <p className="mt-1.5 min-h-9 flex-1 text-sm text-slate-400">{service.description || ""}</p>
                      <div className="mt-5">
                        <span className="inline-flex items-baseline gap-1.5 rounded-full border border-sky-300/30 bg-sky-400/10 px-4 py-1.5 text-lg font-semibold tabular-nums text-sky-200 shadow-[0_0_24px_-4px_rgba(56,189,248,0.7)]">
                          {inrFormatter.format(Number(service.price))}
                          {service.unit ? <span className="text-sm font-medium text-sky-200/70">{`${service.unit}`}</span> : null}
                        </span>
                      </div>
                    </TiltCard>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}

function labelize(value: string) {
  if (!value || value === "-") return value
  return value
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ")
}
