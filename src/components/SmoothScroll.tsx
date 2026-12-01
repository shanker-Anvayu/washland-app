"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"
import Lenis from "lenis"
import { gsap, ScrollTrigger } from "@/lib/gsap"

// Public storefront routes that get Lenis smooth scrolling.
const SMOOTH_ROUTES = ["/", "/pricing", "/book-service", "/locations", "/contact"]

/**
 * Lenis + GSAP ScrollTrigger, driven from a single gsap.ticker so there is
 * one RAF loop (no jitter). Mounted once in the root layout; only active on
 * public storefront routes and never when the user prefers reduced motion.
 */
export default function SmoothScroll() {
  const pathname = usePathname()
  const enabled = SMOOTH_ROUTES.includes(pathname)

  useEffect(() => {
    if (!enabled) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

    const lenis = new Lenis({ lerp: 0.1, smoothWheel: true, anchors: true })
    lenis.on("scroll", ScrollTrigger.update)

    const tick = (time: number) => lenis.raf(time * 1000)
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)

    return () => {
      gsap.ticker.remove(tick)
      gsap.ticker.lagSmoothing(500, 33)
      lenis.destroy()
    }
  }, [enabled])

  return null
}
