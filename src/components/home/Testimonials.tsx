"use client"

import { Fragment, useRef } from "react"
import { Star } from "lucide-react"
import { gsap, useGSAP, ScrollTrigger, MOTION_OK } from "@/lib/gsap"
import SectionHeader from "@/components/home/fx/SectionHeader"

const testimonials = [
  { name: "Ananya R.", rating: 5, text: "Excellent service! Washland made my laundry hassle-free with quick pickup and delivery. My clothes came back fresh and neatly folded!" },
  { name: "Vikram S.", rating: 5, text: "Super convenient! I love how easy it is to schedule a pickup. Clothes are always perfectly washed and ironed." },
  { name: "Priya M.", rating: 5, text: "Outstanding quality and service! My sarees and delicate clothes are handled with such care. Highly recommend!" },
  { name: "Rahul K.", rating: 5, text: "Best laundry service in Hyderabad. Reliable, affordable, and the staff is very professional." },
]

function Card({ t, hidden }: { t: (typeof testimonials)[number]; hidden?: boolean }) {
  return (
    <figure
      aria-hidden={hidden || undefined}
      className="w-[20rem] shrink-0 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:w-[24rem]"
    >
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 to-primary text-base font-bold text-white" aria-hidden>
          {t.name.charAt(0)}
        </span>
        <figcaption>
          <span className="block font-semibold text-[#0F172A]">{t.name}</span>
          <span className="mt-0.5 flex" role="img" aria-label={`${t.rating} out of 5 stars`}>
            {Array.from({ length: t.rating }).map((_, i) => (
              <Star key={i} className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden />
            ))}
          </span>
        </figcaption>
      </div>
      <blockquote className="mt-4 leading-relaxed text-slate-700">&quot;{t.text}&quot;</blockquote>
    </figure>
  )
}

/**
 * Infinite white-card testimonial marquee. Drifts on its own, speeds up and flips with scroll
 * velocity/direction, eases to a stop on hover/focus so cards can be read. Without motion it is a
 * plain horizontally-scrollable row.
 */
export default function Testimonials() {
  const ref = useRef<HTMLElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        const track = trackRef.current
        const root = ref.current
        if (!track || !root) return

        const drift = gsap.to(track, { xPercent: -50, ease: "none", duration: 60, repeat: -1 })
        let hovering = false
        const hold = (on: boolean) => {
          hovering = on
          gsap.to(drift, { timeScale: on ? 0 : 1, duration: 0.6, ease: "power2.out", overwrite: true })
        }
        const on = () => hold(true)
        const off = () => hold(false)
        track.addEventListener("pointerenter", on)
        track.addEventListener("pointerleave", off)
        track.addEventListener("focusin", on)
        track.addEventListener("focusout", off)

        const st = ScrollTrigger.create({
          start: 0,
          end: "max",
          onUpdate: (self) => {
            if (hovering) return
            const boost = gsap.utils.clamp(0, 5, Math.abs(self.getVelocity()) / 500)
            const dir = self.direction === -1 ? -1 : 1
            gsap.to(drift, { timeScale: dir * (1 + boost), duration: 0.3, overwrite: true })
          },
        })
        const settle = () => {
          if (!hovering) gsap.to(drift, { timeScale: 1, duration: 0.9, ease: "power2.out", overwrite: true })
        }
        ScrollTrigger.addEventListener("scrollEnd", settle)
        const io = new IntersectionObserver(([entry]) => (entry.isIntersecting ? drift.play() : drift.pause()))
        io.observe(root)

        return () => {
          io.disconnect()
          ScrollTrigger.removeEventListener("scrollEnd", settle)
          st.kill()
          track.removeEventListener("pointerenter", on)
          track.removeEventListener("pointerleave", off)
          track.removeEventListener("focusin", on)
          track.removeEventListener("focusout", off)
          drift.kill()
        }
      })
      return () => mm.revert()
    },
    { scope: ref }
  )

  const half = (key: string, hidden: boolean) => (
    <div key={key} className="flex shrink-0 gap-5 pr-5" aria-hidden={hidden || undefined}>
      {[0, 1].map((rep) => (
        <Fragment key={rep}>
          {testimonials.map((t) => (
            <Card key={`${rep}-${t.name}`} t={t} hidden={hidden || rep === 1} />
          ))}
        </Fragment>
      ))}
    </div>
  )

  return (
    <section ref={ref} className="relative overflow-hidden bg-[#F4F8FC] py-20 text-[#0F172A] sm:py-28" aria-labelledby="testimonials-heading">
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          id="testimonials-heading"
          tone="light"
          eyebrow="TESTIMONIALS"
          lines={["What Our", "Customers Say"]}
          sub="Don't just take our word for it - hear from our satisfied customers"
        />
      </div>

      <div className="relative mt-14 overflow-x-auto motion-safe:overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]">
        <div ref={trackRef} className="flex w-max will-change-transform">
          {half("a", false)}
          {half("b", true)}
        </div>
      </div>
    </section>
  )
}
