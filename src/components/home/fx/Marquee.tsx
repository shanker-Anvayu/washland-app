"use client"

import { Fragment, useRef } from "react"
import { gsap, useGSAP, ScrollTrigger, MOTION_OK } from "@/lib/gsap"
import { cn } from "@/components/ui/cn"

interface MarqueeProps {
  items: string[]
  className?: string
}

/**
 * Kinetic ticker. Drifts constantly; scrolling speeds it up, flips its direction with the scroll
 * direction and skews it with scroll velocity (adapted from effects-lab velocity gallery).
 * Pauses when off-screen. Static (no motion) for reduced motion.
 */
export default function Marquee({ items, className }: MarqueeProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        const root = rootRef.current
        const track = trackRef.current
        if (!root || !track) return

        const drift = gsap.to(track, { xPercent: -50, ease: "none", duration: 32, repeat: -1 })
        const skew = gsap.quickTo(track, "skewX", { duration: 0.5, ease: "power3.out" })

        const st = ScrollTrigger.create({
          start: 0,
          end: "max",
          onUpdate: (self) => {
            const v = self.getVelocity()
            const boost = gsap.utils.clamp(0, 7, Math.abs(v) / 350)
            const dir = self.direction === -1 ? -1 : 1
            gsap.to(drift, { timeScale: dir * (1 + boost), duration: 0.25, overwrite: true })
            skew(gsap.utils.clamp(-12, 12, -v / 130))
          },
        })
        const settle = () => {
          gsap.to(drift, { timeScale: 1, duration: 0.9, ease: "power2.out", overwrite: true })
          skew(0)
        }
        ScrollTrigger.addEventListener("scrollEnd", settle)

        const io = new IntersectionObserver(([entry]) => (entry.isIntersecting ? drift.play() : drift.pause()))
        io.observe(root)

        return () => {
          io.disconnect()
          ScrollTrigger.removeEventListener("scrollEnd", settle)
          st.kill()
          drift.kill()
        }
      })
      return () => mm.revert()
    },
    { scope: rootRef }
  )

  const half = (key: string) => (
    <div key={key} className="flex shrink-0 items-center" aria-hidden={key !== "a"}>
      {[0, 1].map((rep) => (
        <Fragment key={rep}>
          {items.map((text, i) => (
            <span key={`${rep}-${i}`} className="flex items-center">
              <span
                className={cn(
                  "px-6 text-[clamp(1.5rem,3.2vw,2.75rem)] font-black uppercase leading-none tracking-tight",
                  i % 2 === 0 ? "text-white" : "text-transparent [-webkit-text-stroke:1.5px_rgba(186,230,253,0.85)]"
                )}
              >
                {text}
              </span>
              <span aria-hidden className="text-sky-300">◆</span>
            </span>
          ))}
        </Fragment>
      ))}
    </div>
  )

  return (
    <div ref={rootRef} className={cn("overflow-hidden border-y border-white/10 bg-white/[0.03] py-4 backdrop-blur-sm", className)}>
      <div ref={trackRef} className="flex w-max will-change-transform">
        {half("a")}
        {half("b")}
      </div>
    </div>
  )
}
