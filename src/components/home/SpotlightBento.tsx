"use client"

import { useId, useRef } from "react"
import Image from "next/image"
import { ShieldCheck, Sparkles, Truck } from "lucide-react"
import { gsap, useGSAP, ScrollTrigger, MOTION_OK } from "@/lib/gsap"
import SectionHeader from "@/components/home/fx/SectionHeader"
import TiltCard from "@/components/home/fx/TiltCard"
import { cn } from "@/components/ui/cn"

const iconBox = "relative z-10 flex h-11 w-11 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-sky-700"

// Metric strip (final text is exactly "24h", "7", "4.9★"; the counters animate up to these values).
const metrics = [
  { to: 24, decimals: 0, suffix: "h", label: "Express Turnaround" },
  { to: 7, decimals: 0, suffix: "", label: "Days a Week" },
  { to: 4.9, decimals: 1, suffix: "★", label: "Rating" },
]

/** Glowing aqua shield + droplet with concentric pulse rings. */
function ShieldDroplet({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, "")
  return (
    <svg viewBox="0 0 300 300" className={cn("overflow-visible", className)} aria-hidden>
      <defs>
        <linearGradient id={`${uid}-shield`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#38BDF8" stopOpacity="0.35" />
          <stop offset="1" stopColor="#0284C7" stopOpacity="0.18" />
        </linearGradient>
        <linearGradient id={`${uid}-drop`} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#E0F7FF" />
          <stop offset="0.5" stopColor="#38BDF8" />
          <stop offset="1" stopColor="#0284C7" />
        </linearGradient>
        <radialGradient id={`${uid}-glow`}>
          <stop offset="0" stopColor="#38BDF8" stopOpacity="0.28" />
          <stop offset="1" stopColor="#38BDF8" stopOpacity="0" />
        </radialGradient>
        <filter id={`${uid}-blur`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>

      <circle className="viz-glow" cx="150" cy="150" r="130" fill={`url(#${uid}-glow)`} />
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} className="pulse-ring" cx="150" cy="150" r="70" fill="none" stroke="#38BDF8" strokeWidth="1.5" opacity="0.5" />
      ))}
      <circle cx="150" cy="150" r="118" fill="none" stroke="rgba(2,132,199,0.3)" strokeDasharray="2 8" />

      <g className="viz-float">
        <path d="M150 58 L218 84 V146 C218 192 187 222 150 240 C113 222 82 192 82 146 V84 Z" fill={`url(#${uid}-shield)`} stroke="#0284C7" strokeOpacity="0.6" strokeWidth="1.5" />
        <path d="M150 58 L218 84 V146 C218 192 187 222 150 240" fill="none" stroke="#0EA5E9" strokeOpacity="0.4" strokeWidth="1" />
        {/* droplet glow + body + highlight */}
        <path d="M150 104 C150 104 120 142 120 166 A30 30 0 0 0 180 166 C180 142 150 104 150 104 Z" fill="#38BDF8" opacity="0.6" filter={`url(#${uid}-blur)`} />
        <path d="M150 104 C150 104 120 142 120 166 A30 30 0 0 0 180 166 C180 142 150 104 150 104 Z" fill={`url(#${uid}-drop)`} />
        <path d="M137 150 C132 158 130 166 133 174" fill="none" stroke="#fff" strokeOpacity="0.8" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="168" cy="178" r="3" fill="#fff" opacity="0.7" />
      </g>
    </svg>
  )
}

export default function SpotlightBento() {
  const rootRef = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        const root = rootRef.current
        if (!root) return

        // Photo drifts against the scroll (same language as the hero).
        gsap.fromTo(".promise-img", { yPercent: -7, scale: 1.12 }, { yPercent: 7, scale: 1.12, ease: "none", scrollTrigger: { trigger: root, start: "top bottom", end: "bottom top", scrub: true } })

        // 3D rise-in across every card and the metric strip.
        gsap.from(".promise-tile", {
          y: 70,
          opacity: 0,
          rotationX: -22,
          transformPerspective: 1000,
          transformOrigin: "50% 100%",
          duration: 0.95,
          stagger: 0.12,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: { trigger: ".promise-grid", start: "top 82%", once: true },
        })

        // Metric counters + stagger
        const nums = gsap.utils.toArray<HTMLElement>(".metric-num", root)
        gsap.from(".metric", { y: 24, opacity: 0, duration: 0.7, stagger: 0.12, ease: "power3.out", clearProps: "transform,opacity", scrollTrigger: { trigger: ".metric-strip", start: "top 88%", once: true } })
        nums.forEach((el, i) => {
          const m = metrics[i]
          const proxy = { v: 0 }
          gsap.to(proxy, {
            v: m.to,
            duration: 1.6,
            ease: "power2.out",
            onUpdate: () => { el.textContent = `${proxy.v.toFixed(m.decimals)}${m.suffix}` },
            onComplete: () => { el.textContent = `${m.to.toFixed(m.decimals)}${m.suffix}` },
            scrollTrigger: { trigger: ".metric-strip", start: "top 88%", once: true },
          })
        })

        // Shield/droplet visualization: pulse rings, float, breathing glow. Paused off-screen.
        const viz = gsap.timeline({ paused: true })
        viz
          .fromTo(".pulse-ring", { scale: 0.55, opacity: 0.55 }, { scale: 1.9, opacity: 0, svgOrigin: "150 150", duration: 3.6, ease: "sine.out", stagger: 0.9, repeat: -1 }, 0)
        const float = gsap.to(".viz-float", { y: -8, duration: 2.6, ease: "sine.inOut", yoyo: true, repeat: -1, paused: true })
        const glow = gsap.to(".viz-glow", { opacity: 0.55, scale: 1.08, svgOrigin: "150 150", duration: 2.2, ease: "sine.inOut", yoyo: true, repeat: -1, paused: true })
        const st = ScrollTrigger.create({
          trigger: ".viz-card",
          start: "top bottom",
          end: "bottom top",
          onToggle: (self) => {
            ;[viz, float, glow].forEach((t) => t.paused(!self.isActive))
          },
        })
        return () => {
          st.kill()
          viz.kill()
          float.kill()
          glow.kill()
        }
      })
      return () => mm.revert()
    },
    { scope: rootRef }
  )

  return (
    <section ref={rootRef} className="relative isolate overflow-hidden bg-[#F4F8FC] py-24 text-white sm:py-32" aria-labelledby="promise-heading">
      {/* Photo backdrop: 3353px source with the brand-blue grade baked in (no blend modes while scrolling) */}
      <div aria-hidden className="absolute inset-0 -z-10">
        <div className="promise-img absolute inset-0 will-change-transform">
          <Image src="/images/hero-dryers-graded.jpg" alt="" fill quality={90} sizes="100vw" className="object-cover object-center" />
        </div>
        {/* Light overlay: just enough navy behind the heading, clearing to bright behind the cards */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B192C]/85 via-[#0B192C]/55 via-30% to-[#0B192C]/5" />
        {/* Seamless hand-off: navy from the process section above, ice-white into Services below */}
        <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-[#060B14] to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-[#F4F8FC] via-[#F4F8FC]/70 to-transparent" />
      </div>
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          id="promise-heading"
          eyebrow="OUR PROMISE"
          lines={["The Washland", "Promise"]}
          sub="Care you can count on with every order."
        />

        <div className="promise-grid mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:grid-rows-2">
          {/* Fabric-safe care (large) */}
          <div className="promise-tile viz-card sm:col-span-2 lg:row-span-2">
            <TiltCard tone="frost" as="div" tilt={5} className="relative min-h-[22rem] overflow-hidden p-6 sm:p-8 lg:h-full">
              <ShieldDroplet className="pointer-events-none absolute -right-6 top-1/2 w-[78%] max-w-[26rem] -translate-y-1/2 opacity-50 sm:opacity-100 lg:-right-2 lg:w-[62%]" />
              <div className="relative flex h-full min-h-[18rem] flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className={iconBox} aria-hidden><Sparkles className="h-5 w-5" /></span>
                  <span className="rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 font-mono text-[10px] tracking-wider text-emerald-800">FABRIC-SAFE</span>
                </div>
                <div>
                  <p className="text-[clamp(4rem,9vw,7.5rem)] font-black leading-none tracking-tighter text-sky-600">100%</p>
                  <h3 className="mt-2 text-2xl font-semibold text-[#0F172A] sm:text-3xl">Fabric-Safe Care</h3>
                  <p className="mt-3 max-w-md text-base leading-relaxed text-slate-600">We use eco-friendly, fabric-safe detergents and advanced cleaning techniques.</p>
                </div>
              </div>
            </TiltCard>
          </div>

          <div className="promise-tile">
            <TiltCard tone="frost" as="div" tilt={7} className="flex h-full min-h-[14rem] flex-col justify-between p-6 sm:p-7">
              <span className={iconBox} aria-hidden><Truck className="h-5 w-5" /></span>
              <div className="mt-8">
                <h3 className="text-xl font-semibold text-[#0F172A]">Free Pickup &amp; Delivery</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">Convenient pickup and delivery at your doorstep, free within 12 km.</p>
              </div>
            </TiltCard>
          </div>

          <div className="promise-tile">
            <TiltCard tone="frost" as="div" tilt={7} className="flex h-full min-h-[14rem] flex-col justify-between p-6 sm:p-7">
              <span className={iconBox} aria-hidden><ShieldCheck className="h-5 w-5" /></span>
              <div className="mt-8">
                <h3 className="text-xl font-semibold text-[#0F172A]">100% Satisfaction Guarantee</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">Not happy? We&apos;ll make it right or refund your money.</p>
              </div>
            </TiltCard>
          </div>

          {/* By the numbers (wide) */}
          <div className="promise-tile metric-strip sm:col-span-2">
            <TiltCard tone="frost" as="div" tilt={4} className="h-full p-6 sm:p-8">
              <dl className="grid h-full grid-cols-3 items-center gap-4 text-center">
                {metrics.map((m) => (
                  <div key={m.label} className="metric">
                    <dd className="metric-num text-3xl font-black tabular-nums tracking-tight text-[#0F172A] sm:text-5xl">
                      {m.to.toFixed(m.decimals)}{m.suffix}
                    </dd>
                    <dt className="mt-1 text-xs text-slate-600 sm:text-sm">{m.label}</dt>
                  </div>
                ))}
              </dl>
            </TiltCard>
          </div>
        </div>
      </div>
    </section>
  )
}
