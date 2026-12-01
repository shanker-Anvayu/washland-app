"use client"

import { useEffect, useRef, useState } from "react"
import { Home, Smartphone, Sparkles, type LucideIcon } from "lucide-react"
import { gsap, useGSAP, ScrollTrigger, MOTION_OK } from "@/lib/gsap"
import { cn } from "@/components/ui/cn"

// Step wording is the client's existing "How It Works" copy; `word` is the display headline.
const steps: { n: string; word: string; icon: LucideIcon; title: string; desc: string }[] = [
  { n: "01", word: "Pickup", icon: Smartphone, title: "Book Online or Call", desc: "Schedule your service online, via WhatsApp, or give us a call — our team will collect your clothes from your doorstep at your convenience." },
  { n: "02", word: "Deep Enzyme Wash", icon: Sparkles, title: "We Wash, Dry & Treat with Care", desc: "We wash, dry, and clean your clothes using advanced techniques and fabric-safe detergents to ensure perfect results." },
  { n: "03", word: "Crisp Delivery", icon: Home, title: "We Deliver Fresh & Folded", desc: "Once cleaned and neatly folded, your clothes are delivered back to you — fresh, pressed, and ready to wear." },
]

const BUBBLES = [6, 14, 23, 31, 40, 47, 55, 63, 71, 78, 86, 93].map((left, i) => ({ left, size: 10 + ((i * 7) % 5) * 6 }))

export default function PinnedProcess() {
  const rootRef = useRef<HTMLElement>(null)
  const [animated, setAnimated] = useState(false)

  // Pinned storytelling only when motion is OK; otherwise a plain, fully readable layout.
  useEffect(() => {
    const mq = window.matchMedia(MOTION_OK)
    const update = () => setAnimated(mq.matches)
    update()
    mq.addEventListener("change", update)
    return () => mq.removeEventListener("change", update)
  }, [])

  useGSAP(
    () => {
      if (!animated) return
      const root = rootRef.current
      if (!root) return
      const q = gsap.utils.selector(root)

      const stepEls = q(".pstep")
      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: { trigger: root, pin: true, start: "top top", end: "+=300%", scrub: 0.6, anticipatePin: 1, fastScrollEnd: true, invalidateOnRefresh: true },
      })

      // Wash-to-fresh: grime fades, the room gets brighter and bluer.
      tl.to(q(".p-bg1"), { opacity: 1, duration: 1 }, 0)
        .to(q(".p-bg2"), { opacity: 1, duration: 1 }, 1)
        .to(q(".p-bg3"), { opacity: 1, duration: 1 }, 2)
        .to(q(".p-stains"), { opacity: 0, scale: 1.35, duration: 3 }, 0)
        .to(q(".p-glow"), { opacity: 1, duration: 3 }, 0)
        .to(q(".p-bubble"), { y: () => -(window.innerHeight * 1.25), duration: 3, stagger: { each: 0.12, from: "random" } }, 0)

      // Steps: scale-in typography, cards emerging out of 3D depth, then exit.
      stepEls.forEach((el, i) => {
        const word = el.querySelector(".p-word")
        const card = el.querySelector(".p-card")
        const num = el.querySelector(".p-num")
        if (i > 0) {
          tl.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.05 }, i - 0.02)
            .fromTo(word, { scale: 0.5, opacity: 0, yPercent: 40, rotationX: -35, transformOrigin: "50% 100%" }, { scale: 1, opacity: 1, yPercent: 0, rotationX: 0, duration: 0.45, ease: "power2.out" }, i)
            .fromTo(num, { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.3, ease: "power2.out" }, i + 0.05)
            .fromTo(card, { z: -700, rotationY: 28, opacity: 0, y: 70 }, { z: 0, rotationY: 0, opacity: 1, y: 0, duration: 0.5, ease: "power2.out" }, i + 0.12)
        }
        if (i < stepEls.length - 1) {
          tl.to(word, { scale: 1.6, opacity: 0, yPercent: -30, duration: 0.3, ease: "power2.in" }, i + 0.7)
            .to(card, { z: 350, rotationY: -22, opacity: 0, y: -50, duration: 0.3, ease: "power2.in" }, i + 0.68)
            .to(num, { opacity: 0, duration: 0.2 }, i + 0.7)
            .to(el, { autoAlpha: 0, duration: 0.05 }, i + 0.98)
        }
      })

      // Morphing progress: ring draws, counter counts, nodes light, rail fills.
      const proxy = { p: 0 }
      const pct = q(".p-pct")[0] as HTMLElement | undefined
      let lastPct = -1
      tl.fromTo(q(".p-ring"), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 3 }, 0)
        .to(proxy, { p: 100, duration: 3, onUpdate: () => { const v = Math.round(proxy.p); if (pct && v !== lastPct) { lastPct = v; pct.textContent = `${v}%` } } }, 0)
        .fromTo(q(".p-rail-fill"), { scaleX: 0 }, { scaleX: 1, duration: 3, transformOrigin: "0% 50%" }, 0)
      q(".p-node").forEach((node, i) => {
        tl.to(node, { backgroundColor: "#ffffff", scale: 1.35, duration: 0.2, ease: "back.out(2)" }, i)
      })
      q(".p-node-label").forEach((label, i) => {
        tl.to(label, { opacity: 1, color: "#ffffff", duration: 0.2 }, i)
      })
      // Atmospheric dissolve into the next section as the process completes.
      tl.fromTo(q(".p-fade"), { opacity: 0 }, { opacity: 1, duration: 0.5 }, 2.5)
        .to(q(".p-chrome"), { opacity: 0, y: -14, duration: 0.35, ease: "power1.in" }, 2.65)

      // Page layout changed (pin spacer added): recompute trigger positions of everything else.
      const refresh = gsap.delayedCall(0.15, () => ScrollTrigger.refresh())
      return () => refresh.kill()
    },
    { scope: rootRef, dependencies: [animated], revertOnUpdate: true }
  )

  if (!animated) {
    return (
      <section ref={rootRef} className="relative bg-[#0F172A] py-16 text-white sm:py-20" aria-labelledby="process-heading">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent via-[#062846]/80 to-[#060B14]" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 id="process-heading" className="text-center text-3xl font-bold tracking-tight sm:text-4xl">How It Works</h2>
          <ol className="mt-12 grid gap-6 md:grid-cols-3">
            {steps.map(({ n, word, icon: Icon, title, desc }) => (
              <li key={n} className="rounded-3xl border border-white/15 bg-white/5 p-6">
                <p className="font-mono text-xs tracking-[0.3em] text-sky-300">{n}</p>
                <p className="mt-2 text-3xl font-black uppercase tracking-tight">{word}</p>
                <div className="mt-5 flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary" aria-hidden><Icon className="h-5 w-5" /></span>
                  <h3 className="text-lg font-semibold">{title}</h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-slate-300">{desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    )
  }

  return (
    <section ref={rootRef} className="relative h-[100svh] overflow-hidden bg-[#0F172A] text-white" aria-labelledby="process-heading">
      <div className="absolute inset-0 bg-[#0F172A]" aria-hidden />
      <div className="p-bg1 absolute inset-0 bg-[#0B3A5B] opacity-0" aria-hidden />
      <div className="p-bg2 absolute inset-0 bg-[#0369A1] opacity-0" aria-hidden />
      <div className="p-bg3 absolute inset-0 bg-[#0284C7] opacity-0" aria-hidden />
      <div
        className="p-stains absolute inset-0 will-change-transform [background:radial-gradient(28%_30%_at_18%_30%,rgba(100,116,139,0.35),transparent),radial-gradient(24%_26%_at_78%_22%,rgba(71,85,105,0.4),transparent),radial-gradient(30%_30%_at_62%_80%,rgba(100,116,139,0.3),transparent)]"
        aria-hidden
      />
      <div className="p-glow absolute inset-0 opacity-0 [background:radial-gradient(60%_55%_at_50%_55%,rgba(125,211,252,0.35),transparent_70%)]" aria-hidden />

      {BUBBLES.map((b, i) => (
        <span
          key={i}
          aria-hidden
          className="p-bubble absolute -bottom-10 rounded-full border border-white/40 bg-white/10"
          style={{ left: `${b.left}%`, width: b.size, height: b.size }}
        />
      ))}

      {/* Header + morphing progress ring */}
      <div className="p-chrome absolute inset-x-0 top-0 z-10 mx-auto flex max-w-7xl items-start justify-between px-4 pt-24 sm:px-6 lg:px-8">
        <div>
          <p className="font-mono text-xs tracking-[0.3em] text-sky-200">THE WASHLAND PROCESS</p>
          <h2 id="process-heading" className="mt-2 text-xl font-bold tracking-tight sm:text-2xl">How It Works</h2>
        </div>
        <div className="relative h-16 w-16 sm:h-20 sm:w-20" aria-hidden>
          <svg viewBox="0 0 48 48" className="h-full w-full -rotate-90">
            <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="3" />
            <circle className="p-ring" cx="24" cy="24" r="20" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1} />
          </svg>
          <span className="p-pct absolute inset-0 flex items-center justify-center text-xs font-bold sm:text-sm">0%</span>
        </div>
      </div>

      {/* Steps */}
      <div className="absolute inset-0 [perspective:1200px]">
        {steps.map(({ n, word, icon: Icon, title, desc }, i) => (
          <div key={n} className={cn("pstep absolute inset-0 flex flex-col items-center justify-center px-4 text-center", i > 0 && "invisible")}>
            <p className="p-num font-mono text-sm tracking-[0.4em] text-sky-200">STEP {n}</p>
            <h3 className="p-word mt-3 text-[clamp(2.75rem,10.5vw,10rem)] font-black uppercase leading-[0.88] tracking-tighter will-change-transform [transform-style:preserve-3d]">{word}</h3>
            <article className="p-card mt-8 w-full max-w-xl rounded-3xl border border-white/20 bg-[#0B2540]/90 p-6 text-left shadow-2xl will-change-transform sm:p-7">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary" aria-hidden><Icon className="h-5 w-5" /></span>
                <h4 className="text-lg font-semibold sm:text-xl">{title}</h4>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-200 sm:text-base">{desc}</p>
            </article>
          </div>
        ))}
      </div>

      {/* Bottom edge dissolves into the obsidian of the next section */}
      <div aria-hidden className="p-fade pointer-events-none absolute inset-x-0 bottom-0 z-[5] h-56 bg-gradient-to-b from-transparent via-[#062846]/80 to-[#060B14] opacity-0" />

      {/* Bottom rail with nodes */}
      <div className="p-chrome absolute inset-x-0 bottom-14 z-10 mx-auto max-w-3xl px-6" aria-hidden>
        <div className="relative h-1 rounded-full bg-white/20">
          <div className="p-rail-fill absolute inset-0 origin-left rounded-full bg-white" />
          <div className="absolute inset-x-0 -top-[7px] flex justify-between">
            {steps.map((s) => (
              <div key={s.n} className="flex flex-col items-center">
                <span className="p-node h-[18px] w-[18px] rounded-full border-2 border-white/60 bg-[#0F172A]" />
                <span className="p-node-label mt-3 whitespace-nowrap font-mono text-[10px] tracking-[0.2em] text-white/60 opacity-70 sm:text-xs">{s.word.toUpperCase()}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
