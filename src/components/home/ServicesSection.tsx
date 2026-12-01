"use client"

import { useMemo, useRef, useState } from "react"
import Link from "next/link"
import { BedDouble, Footprints, Search, ShoppingBag, Shirt, Zap, type LucideIcon } from "lucide-react"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { buttonStyles } from "@/components/ui"
import SectionHeader from "@/components/home/fx/SectionHeader"
import TiltCard from "@/components/home/fx/TiltCard"
import Magnetic from "@/components/home/fx/Magnetic"

export interface PricingItem {
  id?: string
  title?: string
  name?: string
  description?: string
  price?: number
  unit?: string
}

type ServiceKind = "shirt" | "linen" | "shoe" | "bag" | "express"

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

export default function ServicesSection({ items, loading }: { items: PricingItem[]; loading: boolean }) {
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
  const visible = needle ? services.filter((s) => `${s.name} ${s.desc}`.toLowerCase().includes(needle)) : services

  useGSAP(
    () => {
      if (loading || visible.length === 0) return // nothing to animate yet (skeleton / empty state)
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        // Wave reveal: each tile rises out of 3D depth, rippling across the grid.
        gsap.from(".svc-card", {
          y: 60,
          opacity: 0,
          rotationX: -24,
          scale: 0.94,
          transformPerspective: 900,
          transformOrigin: "50% 100%",
          duration: 0.9,
          stagger: { amount: 0.7, from: "start", grid: "auto" },
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: { trigger: ".svc-grid", start: "top 88%", once: true },
        })
      })
      return () => mm.revert()
    },
    { scope: ref, dependencies: [needle, loading, services.length], revertOnUpdate: true }
  )

  return (
    <section ref={ref} id="services" className="relative scroll-mt-24 overflow-hidden bg-[#F4F8FC] py-20 text-[#0F172A] sm:py-28" aria-labelledby="pricing-heading">
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader
            id="pricing-heading"
            tone="light"
            eyebrow="SERVICES / PRICING"
            lines={["Our Services"]}
            sub="Comprehensive cleaning solutions for all your needs"
          />

          {!loading && services.length > 1 && (
            <div className="w-full lg:max-w-sm">
              <label htmlFor="svc-search" className="sr-only">Search services</label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-4 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-sky-600" aria-hidden />
                <input
                  id="svc-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search services…"
                  className="h-12 w-full rounded-full border border-slate-200 bg-white pl-11 pr-4 text-sm text-slate-900 shadow-sm placeholder:text-slate-500 transition focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-200"
                />
              </div>
            </div>
          )}
        </div>

        <div className="mt-12" aria-live="polite" aria-busy={loading}>
          {loading ? (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <li key={i} className="h-48 animate-pulse rounded-3xl border border-slate-200 bg-white" />
              ))}
            </ul>
          ) : visible.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
              <h3 className="text-lg font-semibold text-slate-900">{needle ? "No services match your search" : "No services to show right now"}</h3>
              <p className="mx-auto mt-2 max-w-sm text-sm text-slate-600">
                {needle ? "Try a different search term." : "Please check back soon, or view our full pricing page."}
              </p>
              <Link href="/pricing" className={buttonStyles({ variant: "secondary", className: "mt-5" })}>View pricing</Link>
            </div>
          ) : (
            <ul className="svc-grid grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((s, idx) => {
                const Icon = ICONS[s.kind]
                return (
                  <li key={s.key} className="svc-card">
                    <TiltCard as="div" tone="light" tilt={5} className="group flex h-full flex-col overflow-hidden p-6">
                      {/* Specular light sweep on hover */}
                      <span
                        aria-hidden
                        className="pointer-events-none absolute inset-y-0 -left-1/3 z-20 w-1/4 -skew-x-12 bg-gradient-to-r from-transparent via-sky-100/70 to-transparent opacity-0 transition-[translate,opacity] duration-700 ease-out group-hover:translate-x-[550%] group-hover:opacity-100 motion-reduce:hidden"
                      />
                      <span className="absolute right-5 top-5 font-mono text-xs tracking-widest text-slate-400 tabular-nums" aria-hidden>
                        {String(idx + 1).padStart(2, "0")}
                      </span>

                      {/* Icon tile */}
                      <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-sky-200 bg-sky-50 text-sky-600 transition-colors duration-300 group-hover:bg-sky-100" aria-hidden>
                        <Icon className="h-7 w-7" strokeWidth={1.6} />
                      </span>
                      <h3 className="mt-5 text-xl font-semibold tracking-tight text-[#0F172A]">{s.name}</h3>
                      <p className="mt-1.5 min-h-10 flex-1 text-sm leading-relaxed text-slate-600">{s.desc}</p>
                      <p className="mt-5">
                        <span className="inline-flex items-baseline gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-4 py-1.5 text-lg font-semibold tabular-nums text-sky-700">
                          {formatINR(s.price)}
                          {s.unit && <span className="text-sm font-medium text-slate-600">{s.unit}</span>}
                        </span>
                      </p>
                    </TiltCard>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="mt-12 flex justify-center">
          <Magnetic>
            <Link href="/pricing" className={buttonStyles({ size: "lg", className: "shadow-[0_10px_30px_-10px_rgba(2,132,199,0.6)]" })}>View More Services</Link>
          </Magnetic>
        </div>
      </div>
    </section>
  )
}
