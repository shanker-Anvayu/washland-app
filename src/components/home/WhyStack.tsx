"use client"

import { useRef } from "react"
import Link from "next/link"
import { CheckCircle2, Clock, Headphones, Truck, type LucideIcon } from "lucide-react"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { buttonStyles, cn } from "@/components/ui"

// The client's four existing "Why Choose Washland" points, verbatim.
const features: { icon: LucideIcon; title: string; desc: string; tag: string }[] = [
  { icon: Clock, title: "Lightning Fast Service", desc: "Same-day and next-day service available for most items. Express 3-hour service for urgent needs.", tag: "As fast as 3 hours" },
  { icon: Truck, title: "Free Pickup & Delivery", desc: "Convenient pickup and delivery service at your doorstep. Schedule online and track your items in real-time.", tag: "Free within 12 km" },
  { icon: CheckCircle2, title: "100% Satisfaction Guarantee", desc: "We stand behind our work with a complete satisfaction guarantee. Not happy? We'll make it right or refund your money.", tag: "Money-back guarantee" },
  { icon: Headphones, title: "24/7 Customer Support", desc: "Got a question, request, or laundry emergency? We're always just a call or chat away, anytime you need us.", tag: "Always available" },
]

// Static class names so Tailwind can see them: tight 1rem steps so the deck overlaps cleanly.
const stickyTops = ["lg:top-28", "lg:top-32", "lg:top-36", "lg:top-40"]

export default function WhyStack() {
  const ref = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()

      mm.add(MOTION_OK, () => {
        gsap.from(".stack-intro > *", {
          y: 20,
          opacity: 0,
          duration: 0.6,
          stagger: 0.1,
          ease: "power2.out",
          clearProps: "all",
          scrollTrigger: { trigger: ref.current, start: "top 75%", once: true },
        })
      })

      // Deck depth: as each new card glides up over the previous one, the cards beneath tuck back to
      // scale(0.97) (a hair smaller for each further layer). No dimming; scrubbed to scroll.
      mm.add(`${MOTION_OK} and (min-width: 1024px)`, () => {
        const cards = gsap.utils.toArray<HTMLElement>(".stack-card", ref.current)
        const arrival = cards.map(() => 0) // 0..1 progress of each card sliding over the ones above
        const apply = () => {
          cards.forEach((card, i) => {
            let depth = 0
            for (let k = i + 1; k < cards.length; k++) depth += arrival[k]
            gsap.set(card, { scale: 1 - 0.03 * Math.min(depth, 1) - 0.01 * Math.max(0, depth - 1), transformOrigin: "50% 0%" })
          })
        }
        cards.forEach((card, k) => {
          if (k === 0) return
          gsap.to(arrival, {
            [k]: 1,
            ease: "none",
            onUpdate: apply,
            scrollTrigger: { trigger: card, start: "top 88%", end: "top 32%", scrub: true },
          })
        })
        return () => {
          gsap.set(cards, { clearProps: "transform" })
        }
      })

      return () => mm.revert()
    },
    { scope: ref }
  )

  return (
    <section ref={ref} className="relative overflow-clip bg-white py-20 text-[#0F172A] sm:py-28" aria-labelledby="why-heading">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:px-8">
        <div className="stack-intro lg:sticky lg:top-28 lg:self-start">
          <h2 id="why-heading" className="text-4xl font-black tracking-[-0.04em] text-[#0F172A] sm:text-6xl">Why Choose Washland?</h2>
          <p className="mt-4 text-lg leading-relaxed text-slate-600">
            Experience the difference with our premium cleaning services, cutting-edge technology, and customer-first approach.
          </p>
          <Link href="/book-service" className={buttonStyles({ size: "lg", className: "mt-8" })}>
            Book Service Now
          </Link>
        </div>

        <ol className="space-y-5 lg:space-y-0 lg:pb-10">
          {features.map(({ icon: Icon, title, desc, tag }, i) => (
            <li
              key={title}
              className={cn(
                "stack-card relative overflow-hidden rounded-3xl border border-sky-300/40 bg-gradient-to-br from-sky-500 to-blue-700 p-7 text-white shadow-[0_20px_50px_rgba(2,132,199,0.35)] sm:p-9 lg:sticky lg:min-h-[19rem]",
                stickyTops[i],
                i < features.length - 1 && "lg:mb-6"
              )}
            >
              <span aria-hidden className="pointer-events-none absolute -right-4 -top-6 select-none text-[9rem] font-black leading-none text-white/10">
                {String(i + 1).padStart(2, "0")}
              </span>
              <div className="relative flex items-start justify-between gap-4">
                <span className="text-4xl font-black tracking-tight sm:text-5xl">({String(i + 1).padStart(2, "0")})</span>
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15" aria-hidden>
                  <Icon className="h-6 w-6" />
                </span>
              </div>
              <h3 className="relative mt-8 text-2xl font-semibold sm:text-3xl">{title}</h3>
              <p className="relative mt-3 max-w-md text-base leading-relaxed text-sky-50">{desc}</p>
              <span className="relative mt-5 inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">{tag}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
