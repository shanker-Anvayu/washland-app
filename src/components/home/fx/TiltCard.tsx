"use client"

import { useRef, type ReactNode } from "react"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { cn } from "@/components/ui/cn"

interface TiltCardProps {
  children: ReactNode
  className?: string
  /** Max tilt in degrees. */
  tilt?: number
  as?: "article" | "li" | "div"
  /**
   * obsidian: solid dark glass. glass: translucent dark. light: crisp white card for ice/white surfaces.
   * frost: frosted-white card for use over photography.
   */
  tone?: "obsidian" | "glass" | "light" | "frost"
}

/**
 * Frosted obsidian glass card with a live cursor-tracking spotlight (border + surface glow,
 * via the `.spot` CSS) and a subtle 3D perspective tilt (`gsap.quickTo`). Pointer devices only.
 */
export default function TiltCard({ children, className, tilt = 6, as: Tag = "article", tone = "obsidian" }: TiltCardProps) {
  const ref = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(`${MOTION_OK} and (hover: hover) and (pointer: fine)`, () => {
        const el = ref.current
        if (!el) return
        gsap.set(el, { transformPerspective: 900 })
        const rx = gsap.quickTo(el, "rotationX", { duration: 0.5, ease: "power3.out" })
        const ry = gsap.quickTo(el, "rotationY", { duration: 0.5, ease: "power3.out" })
        const onMove = (e: PointerEvent) => {
          const r = el.getBoundingClientRect()
          const px = (e.clientX - r.left) / r.width
          const py = (e.clientY - r.top) / r.height
          el.style.setProperty("--x", `${e.clientX - r.left}px`)
          el.style.setProperty("--y", `${e.clientY - r.top}px`)
          el.style.setProperty("--o", "1")
          ry((px - 0.5) * 2 * tilt)
          rx(-(py - 0.5) * 2 * tilt)
        }
        const onLeave = () => {
          el.style.setProperty("--o", "0")
          rx(0)
          ry(0)
        }
        el.addEventListener("pointermove", onMove)
        el.addEventListener("pointerleave", onLeave)
        return () => {
          el.removeEventListener("pointermove", onMove)
          el.removeEventListener("pointerleave", onLeave)
          el.style.removeProperty("--o")
        }
      })
      return () => mm.revert()
    },
    { scope: ref }
  )

  const Component = Tag as "article"
  return (
    <Component
      ref={ref as React.RefObject<HTMLElement & HTMLDivElement>}
      className={cn(
        "spot rounded-3xl border",
        tone === "glass" && "border-white/20 bg-[#060B14]/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_30px_80px_-30px_rgba(2,132,199,0.55)] backdrop-blur-2xl",
        tone === "obsidian" && "border-sky-400/20 bg-[#0B1528]/90 backdrop-blur-xl",
        tone === "light" && "border-slate-200/80 bg-white shadow-sm transition-colors duration-300 hover:border-sky-300",
        tone === "frost" && "border-white/70 bg-white/90 shadow-[0_24px_60px_-24px_rgba(3,40,80,0.55)]",
        className
      )}
    >
      <div className="relative z-10 h-full">{children}</div>
    </Component>
  )
}
