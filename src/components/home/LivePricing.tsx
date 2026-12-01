"use client"

import { useMemo, useRef, useState } from "react"
import Link from "next/link"
import { BedDouble, Footprints, Search, ShoppingBag, Shirt, Zap, type LucideIcon } from "lucide-react"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { EmptyState, Input, buttonStyles } from "@/components/ui"

type ServiceKind = "shirt" | "linen" | "shoe" | "bag" | "express"

export interface PricingItem {
  id?: string
  title?: string
  name?: string
  description?: string
  price?: number
  unit?: string
}

// Keyword classification used ONLY to pick a decorative icon for each service (never shown as a category).
function detectServiceKind(name: string, description: string): ServiceKind {
  const tokens = `${name} ${description}`.toLowerCase()
  if (tokens.includes("shoe") || tokens.includes("sneaker")) return "shoe"
  if (tokens.includes("bag") || tokens.includes("handbag") || tokens.includes("leather")) return "bag"
  if (
    tokens.includes("bed") || tokens.includes("linen") || tokens.includes("blanket") ||
    tokens.includes("comforter") || tokens.includes("pillow") || tokens.includes("curtain") || tokens.includes("sofa")
  ) return "linen"
  if (tokens.includes("express") || tokens.includes("same day") || tokens.includes("steam")) return "express"
  return "shirt"
}

const ICONS: Record<ServiceKind, LucideIcon> = {
  shirt: Shirt,
  linen: BedDouble,
  shoe: Footprints,
  bag: ShoppingBag,
  express: Zap,
}

function formatINR(n?: number) {
  if (n === undefined || n === null) return "—"
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n)
  } catch {
    return `₹${n}`
  }
}

export default function LivePricing({ items, loading }: { items: PricingItem[]; loading: boolean }) {
  const [query, setQuery] = useState("")
  const ref = useRef<HTMLElement>(null)

  const services = useMemo(
    () =>
      items.map((s, i) => {
        const name = s.title ?? s.name ?? "Service"
        const desc = s.description ?? ""
        return { key: s.id ?? `svc-${i}`, name, desc, price: s.price, unit: s.unit ?? "", kind: detectServiceKind(name, desc) }
      }),
    [items]
  )

  const needle = query.trim().toLowerCase()
  const visible = needle
    ? services.filter((s) => `${s.name} ${s.desc}`.toLowerCase().includes(needle))
    : services

  useGSAP(
    () => {
      if (loading || visible.length === 0) return // nothing to animate yet (skeleton / empty state)
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap.from(".price-card", { y: 18, opacity: 0, duration: 0.4, stagger: 0.06, ease: "power2.out", clearProps: "all" })
      })
      return () => mm.revert()
    },
    { scope: ref, dependencies: [needle, loading, services.length], revertOnUpdate: true }
  )

  return (
    <section ref={ref} id="services" className="bg-background py-16 sm:py-20" aria-labelledby="pricing-heading">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="text-center">
          <h2 id="pricing-heading" className="text-3xl font-bold tracking-tight text-navy sm:text-4xl">Our Services</h2>
          <p className="mt-3 text-lg text-slate-600">Comprehensive cleaning solutions for all your needs</p>
        </div>

        {!loading && services.length > 1 && (
          <div className="mx-auto mt-8 max-w-md">
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search services…"
              aria-label="Search services"
              leftIcon={<Search className="h-4 w-4" aria-hidden />}
            />
          </div>
        )}

        <div className="mt-10" aria-live="polite" aria-busy={loading}>
          {loading ? (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <li key={i} className="h-40 animate-pulse rounded-2xl border border-border bg-surface" />
              ))}
            </ul>
          ) : visible.length === 0 ? (
            <EmptyState
              title={needle ? "No services match your search" : "No services to show right now"}
              description={needle ? "Try a different search term." : "Please check back soon, or view our full pricing page."}
              action={<Link href="/pricing" className={buttonStyles({ variant: "secondary" })}>View pricing</Link>}
            />
          ) : (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((s) => {
                const Icon = ICONS[s.kind]
                return (
                  <li key={s.key} className="price-card flex flex-col rounded-2xl border border-border bg-surface p-5 shadow-sm transition-shadow hover:shadow-md">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-primary" aria-hidden>
                      <Icon className="h-6 w-6" />
                    </span>
                    <h3 className="mt-4 text-lg font-semibold text-navy">{s.name}</h3>
                    <p className="mt-1 min-h-10 flex-1 text-sm text-slate-600">{s.desc}</p>
                    <p className="mt-4 text-lg font-semibold text-accent">{`${formatINR(s.price)} ${s.unit}`}</p>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="mt-8 text-center">
          <Link href="/pricing" className={buttonStyles({ variant: "ghost" })}>View More Services</Link>
        </div>
      </div>
    </section>
  )
}
