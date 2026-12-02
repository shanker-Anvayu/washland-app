"use client"

import { useRef } from "react"
import Link from "next/link"
import { ArrowRight, Building2, Shirt, Sparkles, WashingMachine, Zap, type LucideIcon } from "lucide-react"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { buttonStyles, cn } from "@/components/ui"
import { SERVICE_GROUPS, type ServiceGroupKey } from "@/lib/service-groups"
import SectionHeader from "@/components/home/fx/SectionHeader"
import TiltCard from "@/components/home/fx/TiltCard"
import Magnetic from "@/components/home/fx/Magnetic"

const ICONS: Record<ServiceGroupKey, LucideIcon> = {
  "wash-fold": WashingMachine,
  "wash-iron": Shirt,
  "dry-cleaning": Sparkles,
  "specialty-express": Zap,
  commercial: Building2,
}

// 3 + 2 layout on large screens: the first three cards span 2 of 6 columns, the last two span 3.
const SPANS = ["lg:col-span-2", "lg:col-span-2", "lg:col-span-2", "lg:col-span-3", "lg:col-span-3"]

export default function ServicesSection() {
  const ref = useRef<HTMLElement>(null)

  useGSAP(
    () => {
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
          stagger: 0.12,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: { trigger: ".svc-grid", start: "top 88%", once: true },
        })
      })
      return () => mm.revert()
    },
    { scope: ref }
  )

  return (
    <section ref={ref} id="services" className="relative scroll-mt-24 overflow-hidden bg-[#F4F8FC] py-20 text-[#0F172A] sm:py-28" aria-labelledby="services-heading">
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          id="services-heading"
          tone="light"
          eyebrow="SERVICES"
          lines={["Our Services"]}
          sub="Comprehensive cleaning solutions for all your needs"
        />

        <ul className="svc-grid mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-6">
          {SERVICE_GROUPS.map((group, idx) => {
            const Icon = ICONS[group.key]
            const isCommercial = group.key === "commercial"
            return (
              <li key={group.key} className={cn("svc-card", SPANS[idx])}>
                <TiltCard as="div" tone="light" tilt={5} className="group flex h-full flex-col overflow-hidden p-6">
                  <span className="absolute right-5 top-5 font-mono text-xs tabular-nums tracking-widest text-slate-400" aria-hidden>
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <span
                    className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-sky-200 bg-sky-50 text-sky-600 transition-colors duration-300 group-hover:bg-sky-100"
                    aria-hidden
                  >
                    <Icon className="h-7 w-7" strokeWidth={1.6} />
                  </span>
                  <h3 className="mt-5 text-xl font-semibold tracking-tight text-[#0F172A]">{group.title}</h3>
                  <p className="mt-1.5 flex-1 text-sm leading-relaxed text-slate-600">{group.blurb}</p>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                    {group.startingAt ? (
                      <span className="inline-flex items-baseline gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-4 py-1.5 text-sm font-semibold tabular-nums text-sky-700">
                        <span className="text-xs font-medium text-slate-600">Starting at</span>
                        <span className="text-lg">{group.startingAt}</span>
                      </span>
                    ) : (
                      <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-4 py-1.5 text-sm font-medium text-slate-600">
                        {isCommercial ? "Custom quote" : "Priced per item"}
                      </span>
                    )}
                    <Link
                      href={isCommercial ? "/contact" : `/book-service#${group.key}`}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 hover:text-sky-800"
                    >
                      {isCommercial ? "Get a quote" : "Book now"}
                      <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden />
                    </Link>
                  </div>
                </TiltCard>
              </li>
            )
          })}
        </ul>

        <div className="mt-12 flex justify-center">
          <Magnetic>
            <Link href="/book-service" className={buttonStyles({ size: "lg", className: "shadow-[0_10px_30px_-10px_rgba(2,132,199,0.6)]" })}>
              Book a Service
            </Link>
          </Magnetic>
        </div>
      </div>
    </section>
  )
}
