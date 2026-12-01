"use client"

import { useId, useRef, useState } from "react"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { cn } from "./cn"

export interface WashCycle {
  id: string
  label: string
  status: string
}

export const WASH_CYCLES: WashCycle[] = [
  { id: "wash-fold", label: "Wash & Fold", status: "Eco-Wash • 40°C • Fresh Delivery" },
  { id: "dry-clean", label: "Dry Clean", status: "Gentle Care • Pressed Finish" },
  { id: "express", label: "Express 24h", status: "Priority Wash • Fast Delivery" },
]

// Porthole geometry (viewBox 0 0 400 480)
const CX = 200
const CY = 280
const R_GLASS = 98

/** Horizontal wave strip: period 100, repeats seamlessly when translated by -100. */
function wavePath(startX: number, top: number, bottom: number, amp: number) {
  let d = `M${startX} ${top}`
  for (let x = 0; x < 700; x += 100) {
    d += ` q25 ${-amp} 50 0 t50 0`
  }
  return `${d} L${startX + 700} ${bottom} L${startX} ${bottom} Z`
}

interface WashingMachineHeroProps {
  className?: string
}

export default function WashingMachineHero({ className }: WashingMachineHeroProps) {
  const uid = useId().replace(/:/g, "")
  const rootRef = useRef<HTMLDivElement>(null)
  const [cycle, setCycle] = useState<WashCycle>(WASH_CYCLES[0])
  const spinRef = useRef<(() => void) | null>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        const q = gsap.utils.selector(rootRef)

        // Idle: both wave layers drift sideways forever, water bobs gently.
        const waveBack = gsap.to(q(".wave-back"), { x: -100, duration: 5, ease: "none", repeat: -1 })
        const waveFront = gsap.to(q(".wave-front"), { x: -100, duration: 3.4, ease: "none", repeat: -1 })
        const bob = gsap.to(q(".water"), { y: 5, duration: 2.2, ease: "sine.inOut", yoyo: true, repeat: -1 })

        // Idle: clothes tumble slowly inside the drum.
        const idleSpin = gsap.to(q(".drum-idle"), { rotation: 360, svgOrigin: `${CX} ${CY}`, duration: 28, ease: "none", repeat: -1 })

        // Idle: bubbles rise forever, staggered.
        const bubbles = q(".bubble").map((el, i) => {
          const startX = CX - 70 + gsap.utils.random(0, 140)
          gsap.set(el, { x: startX - CX, y: 0, opacity: 0 })
          return gsap
            .timeline({ repeat: -1, delay: i * 0.55 })
            .to(el, { opacity: 0.85, duration: 0.4 })
            .to(el, { y: -(R_GLASS + 6), duration: gsap.utils.random(2.4, 3.6), ease: "sine.in" }, "<")
            .to(el, { opacity: 0, duration: 0.5 }, ">-0.5")
        })

        // Status pill gentle float.
        gsap.to(q(".status-pill"), { y: -6, duration: 2.6, ease: "sine.inOut", yoyo: true, repeat: -1 })

        // Spin-cycle burst, triggered by the cycle pills.
        spinRef.current = () => {
          idleSpin.pause()
          gsap
            .timeline({ onComplete: () => idleSpin.resume() })
            .to(q(".drum-burst"), { rotation: "+=900", svgOrigin: `${CX} ${CY}`, duration: 1.8, ease: "power3.inOut" }, 0)
            .to([waveBack, waveFront], { timeScale: 5, duration: 0.4, ease: "power2.out" }, 0)
            .to([waveBack, waveFront], { timeScale: 1, duration: 1.2, ease: "power2.inOut" }, 1.1)
            .to(bubbles, { timeScale: 3, duration: 0.4 }, 0)
            .to(bubbles, { timeScale: 1, duration: 1.2 }, 1.1)
            .to(q(".machine"), { x: 1.5, duration: 0.05, repeat: 17, yoyo: true, ease: "none" }, 0.1)
            .set(q(".machine"), { x: 0 })
        }

        return () => {
          spinRef.current = null
          waveBack.kill()
          waveFront.kill()
          bob.kill()
          idleSpin.kill()
          bubbles.forEach((t) => t.kill())
        }
      })
      return () => mm.revert()
    },
    { scope: rootRef }
  )

  function selectCycle(next: WashCycle) {
    if (next.id === cycle.id) {
      spinRef.current?.()
      return
    }
    setCycle(next)
    spinRef.current?.()
  }

  const glassId = `${uid}-glass`
  const gradId = `${uid}-grad`

  return (
    <div ref={rootRef} className={cn("relative mx-auto w-full max-w-[420px]", className)}>
      {/* Floating live status */}
      <div
        className="status-pill absolute -top-2 left-1/2 z-10 -translate-x-1/2 rounded-full border border-border bg-surface px-4 py-1.5 text-xs font-semibold text-navy shadow-md"
        role="status"
        aria-live="polite"
      >
        <span className="mr-2 inline-block h-2 w-2 rounded-full bg-accent align-middle" aria-hidden />
        {cycle.status}
      </div>

      <svg viewBox="0 0 400 480" className="machine h-auto w-full drop-shadow-xl" role="img" aria-label={`Washland washing machine running the ${cycle.label} cycle`}>
        <defs>
          <clipPath id={glassId}>
            <circle cx={CX} cy={CY} r={R_GLASS} />
          </clipPath>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#F0F9FF" />
            <stop offset="1" stopColor="#E0F2FE" />
          </linearGradient>
        </defs>

        {/* Chassis */}
        <rect x="30" y="30" width="340" height="430" rx="34" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="4" />
        <rect x="30" y="30" width="340" height="86" rx="34" fill="#FFFFFF" />
        <path d="M30 116 H370" stroke="#E2E8F0" strokeWidth="4" />

        {/* Control panel */}
        <rect x="58" y="52" width="104" height="42" rx="12" fill="#F8FAFC" stroke="#E2E8F0" strokeWidth="2" />
        <circle cx="76" cy="73" r="5" fill="#10B981" />
        <rect x="88" y="68" width="60" height="10" rx="5" fill="#E2E8F0" />
        <circle cx="290" cy="73" r="26" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="4" />
        <path d="M290 73 L290 54" stroke="#0F172A" strokeWidth="4" strokeLinecap="round" />
        <circle cx="342" cy="73" r="8" fill="#0284C7" />

        {/* Porthole rings */}
        <circle cx={CX} cy={CY} r="136" fill="#F8FAFC" stroke="#E2E8F0" strokeWidth="6" />
        <circle cx={CX} cy={CY} r="114" fill="#0F172A" />
        <circle cx={CX} cy={CY} r={R_GLASS + 4} fill="#FFFFFF" />

        {/* Glass interior */}
        <g clipPath={`url(#${glassId})`}>
          <circle cx={CX} cy={CY} r={R_GLASS} fill={`url(#${gradId})`} />

          {/* Clothes tumbling: burst group wraps idle group so both rotations compose */}
          <g className="drum-burst">
            <g className="drum-idle">
              <ellipse cx={CX - 36} cy={CY + 34} rx="26" ry="15" fill="#BAE6FD" transform={`rotate(-24 ${CX - 36} ${CY + 34})`} />
              <ellipse cx={CX + 34} cy={CY + 20} rx="24" ry="14" fill="#FFFFFF" stroke="#BAE6FD" strokeWidth="2" transform={`rotate(32 ${CX + 34} ${CY + 20})`} />
              <ellipse cx={CX + 4} cy={CY - 30} rx="22" ry="13" fill="#7DD3FC" transform={`rotate(-62 ${CX + 4} ${CY - 30})`} />
              <ellipse cx={CX - 40} cy={CY - 22} rx="18" ry="11" fill="#E0F2FE" stroke="#BAE6FD" strokeWidth="2" transform={`rotate(48 ${CX - 40} ${CY - 22})`} />
            </g>
          </g>

          {/* Water */}
          <g className="water">
            <g className="wave-back" opacity="0.45">
              <path d={wavePath(CX - 250, CY - 2, CY + 140, 9)} fill="#0284C7" />
            </g>
            <g className="wave-front" opacity="0.8">
              <path d={wavePath(CX - 250, CY + 12, CY + 140, 7)} fill="#0284C7" />
            </g>
          </g>

          {/* Bubbles rise from the bottom of the drum */}
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <circle key={i} className="bubble" cx={CX} cy={CY + R_GLASS - 18} r={3 + (i % 3) * 1.5} fill="#FFFFFF" stroke="#BAE6FD" strokeWidth="1" opacity="0" />
          ))}

          {/* Glass highlight */}
          <path d={`M${CX - 70} ${CY - 50} A 84 84 0 0 1 ${CX - 20} ${CY - 84}`} stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round" fill="none" opacity="0.75" />
        </g>

        {/* Porthole rim on top so the glass edge is crisp */}
        <circle cx={CX} cy={CY} r={R_GLASS + 7} fill="none" stroke="#0F172A" strokeWidth="14" />
        <circle cx={CX} cy={CY} r={R_GLASS + 16} fill="none" stroke="#E2E8F0" strokeWidth="3" />

        {/* Feet */}
        <rect x="70" y="460" width="46" height="10" rx="5" fill="#E2E8F0" />
        <rect x="284" y="460" width="46" height="10" rx="5" fill="#E2E8F0" />
      </svg>

      {/* Cycle selector */}
      <div className="mt-5 flex flex-wrap justify-center gap-2" role="group" aria-label="Choose a wash cycle">
        {WASH_CYCLES.map((c) => {
          const active = c.id === cycle.id
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={active}
              onClick={() => selectCycle(c)}
              className={cn(
                "cursor-pointer rounded-full border px-4 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                active
                  ? "border-primary bg-primary text-white"
                  : "border-border bg-surface text-navy hover:border-primary hover:text-primary"
              )}
            >
              {c.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

interface MiniDrumProps {
  size?: number
  /** Animate (water + tumbling). Set false for a static icon. */
  active?: boolean
  className?: string
}

/** Compact porthole icon for orders that are currently being washed / processed. */
export function MiniDrum({ size = 44, active = true, className }: MiniDrumProps) {
  const uid = useId().replace(/:/g, "")
  const ref = useRef<SVGSVGElement>(null)

  useGSAP(
    () => {
      if (!active) return
      const mm = gsap.matchMedia(ref.current ?? undefined)
      mm.add(MOTION_OK, () => {
        gsap.to(".mini-wave", { x: -20, duration: 1.4, ease: "none", repeat: -1 })
        gsap.to(".mini-clothes", { rotation: 360, svgOrigin: "24 24", duration: 3, ease: "none", repeat: -1 })
        gsap.to(".mini-ring", { scale: 1.06, svgOrigin: "24 24", duration: 0.9, ease: "sine.inOut", yoyo: true, repeat: -1 })
      })
      return () => mm.revert()
    },
    { scope: ref, dependencies: [active] }
  )

  const clip = `${uid}-mini`
  return (
    <svg ref={ref} width={size} height={size} viewBox="0 0 48 48" className={className} role="img" aria-label="Washing in progress">
      <defs>
        <clipPath id={clip}>
          <circle cx="24" cy="24" r="15" />
        </clipPath>
      </defs>
      <circle className="mini-ring" cx="24" cy="24" r="21" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="2" />
      <circle cx="24" cy="24" r="17" fill="none" stroke="#0F172A" strokeWidth="3.5" />
      <g clipPath={`url(#${clip})`}>
        <circle cx="24" cy="24" r="15" fill="#F0F9FF" />
        <g className="mini-clothes">
          <ellipse cx="18" cy="29" rx="5" ry="3" fill="#BAE6FD" />
          <ellipse cx="30" cy="20" rx="4.5" ry="2.8" fill="#7DD3FC" />
        </g>
        <path
          className="mini-wave"
          d="M4 27 q5 -4 10 0 t10 0 t10 0 t10 0 t10 0 t10 0 V44 H4 Z"
          fill="#0284C7"
          opacity="0.8"
        />
      </g>
    </svg>
  )
}
