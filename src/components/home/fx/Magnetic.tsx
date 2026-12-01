"use client"

import { useRef, type ReactNode } from "react"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { cn } from "@/components/ui/cn"

interface MagneticProps {
  children: ReactNode
  /** Fraction of the cursor offset the element follows (0-1). */
  strength?: number
  /** Fill the parent width (for full-width buttons). */
  block?: boolean
  className?: string
}

/** Pulls its child toward the cursor when the pointer is near (pointer devices, motion allowed). */
export default function Magnetic({ children, strength = 0.35, block = false, className }: MagneticProps) {
  const areaRef = useRef<HTMLSpanElement>(null)
  const innerRef = useRef<HTMLSpanElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(`${MOTION_OK} and (hover: hover) and (pointer: fine)`, () => {
        const area = areaRef.current
        const inner = innerRef.current
        if (!area || !inner) return
        const x = gsap.quickTo(inner, "x", { duration: 0.6, ease: "elastic.out(1, 0.5)" })
        const y = gsap.quickTo(inner, "y", { duration: 0.6, ease: "elastic.out(1, 0.5)" })
        const onMove = (e: PointerEvent) => {
          const r = inner.getBoundingClientRect()
          // quickTo values are offsets, so measure from the un-pulled centre.
          const cx = r.left + r.width / 2 - (gsap.getProperty(inner, "x") as number)
          const cy = r.top + r.height / 2 - (gsap.getProperty(inner, "y") as number)
          x((e.clientX - cx) * strength)
          y((e.clientY - cy) * strength)
        }
        const onLeave = () => {
          x(0)
          y(0)
        }
        area.addEventListener("pointermove", onMove)
        area.addEventListener("pointerleave", onLeave)
        return () => {
          area.removeEventListener("pointermove", onMove)
          area.removeEventListener("pointerleave", onLeave)
        }
      })
      return () => mm.revert()
    },
    { scope: areaRef }
  )

  return (
    // Generous padded hit area so the pull starts before the cursor reaches the button.
    <span ref={areaRef} className={cn("-m-6 p-6", block ? "block" : "inline-block", className)}>
      <span ref={innerRef} className={cn("will-change-transform", block ? "block" : "inline-block")}>
        {children}
      </span>
    </span>
  )
}
