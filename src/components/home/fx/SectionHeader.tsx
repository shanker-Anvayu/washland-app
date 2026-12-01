"use client"

import { useRef } from "react"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { cn } from "@/components/ui/cn"

interface SectionHeaderProps {
  id: string
  eyebrow: string
  /** Display lines, each revealed from its own mask. */
  lines: string[]
  sub?: string
  align?: "left" | "center"
  /** "dark" = light text for dark/photo backgrounds, "light" = dark slate text for white / ice surfaces. */
  tone?: "dark" | "light"
  className?: string
}

/** Oversized editorial header with a masked line-by-line GSAP reveal on scroll. */
export default function SectionHeader({ id, eyebrow, lines, sub, align = "left", tone = "dark", className }: SectionHeaderProps) {
  const ref = useRef<HTMLDivElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap
          .timeline({ defaults: { ease: "power4.out" }, scrollTrigger: { trigger: ref.current, start: "top 82%", once: true } })
          .from(".sh-eyebrow", { y: 14, opacity: 0, duration: 0.5, clearProps: "all" })
          .from(".sh-line", { yPercent: 115, rotate: 2, duration: 0.95, stagger: 0.1, clearProps: "all" }, "-=0.25")
          .from(".sh-sub", { y: 16, opacity: 0, duration: 0.6, clearProps: "all" }, "-=0.55")
      })
      return () => mm.revert()
    },
    { scope: ref }
  )

  return (
    <div ref={ref} className={cn(align === "center" ? "mx-auto text-center" : "text-left", "max-w-3xl", className)}>
      <p className={cn("sh-eyebrow font-mono text-xs tracking-[0.3em]", tone === "light" ? "text-sky-700" : "text-sky-300")}>{eyebrow}</p>
      <h2 id={id} className={cn("mt-3 scroll-mt-24 font-black leading-[0.95] tracking-[-0.04em] text-[clamp(2.25rem,5.5vw,4.75rem)]", tone === "light" ? "text-[#0F172A]" : "text-white")}>
        {lines.map((line) => (
          <span key={line} className="block overflow-hidden pb-[0.1em]">
            <span className="sh-line block">{line}</span>
          </span>
        ))}
      </h2>
      {sub && <p className={cn("sh-sub mt-4 max-w-xl text-lg", tone === "light" ? "text-slate-600" : "text-slate-200")}>{sub}</p>}
    </div>
  )
}
