"use client"

import gsap from "gsap"
import { useGSAP } from "@gsap/react"
import { ScrollTrigger } from "gsap/ScrollTrigger"

// Register once, import everything GSAP-related from here.
gsap.registerPlugin(useGSAP, ScrollTrigger)

export { gsap, ScrollTrigger, useGSAP }

/** Media query used with gsap.matchMedia() to gate all motion. */
export const MOTION_OK = "(prefers-reduced-motion: no-preference)"
