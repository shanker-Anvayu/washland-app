"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { ArrowRight, CalendarCheck, Check, Clock, ShieldCheck, Sparkles, Truck } from "lucide-react"
import { gsap, useGSAP, ScrollTrigger, MOTION_OK } from "@/lib/gsap"
import { buttonStyles } from "@/components/ui"
import Magnetic from "@/components/home/fx/Magnetic"
import Marquee from "@/components/home/fx/Marquee"

// Defaults match the previous hero; admin-configured copy from /api/public/hero overrides them.
const defaultHero = {
  title: "Premium Dry Cleaning & Laundry",
  subtitle: "Convenient pickup & delivery in your area",
  description:
    "Experience the convenience of professional cleaning with fast turnaround, expert stain removal and free pickup within 12 km.",
  primaryBtnText: "Book Service Now",
  primaryBtnLink: "/book-service",
}

const badges = [
  { icon: Clock, value: "24hr", label: "Express Service" },
  { icon: Truck, value: "Free", label: "Pickup & Delivery" },
  { icon: ShieldCheck, value: "100%", label: "Satisfaction Guarantee" },
]

const TICKER = ["24H Express", "Hygienic Enzyme Wash", "Doorstep Pickup", "Steam Press"]

const STEPS = ["Picked up", "Washing", "Pressing", "Delivered"]

/** Greedy word-wrap into display lines; "&" stays attached to the word after it. */
function toLines(title: string, maxChars = 12): string[] {
  const words = title.trim().split(/\s+/)
  const tokens: string[] = []
  for (let i = 0; i < words.length; i++) {
    if (words[i] === "&" && words[i + 1]) {
      tokens.push(`& ${words[i + 1]}`)
      i++
    } else tokens.push(words[i])
  }
  const lines: string[] = []
  for (const tok of tokens) {
    const last = lines[lines.length - 1]
    if (last && last.length + 1 + tok.length <= maxChars) lines[lines.length - 1] = `${last} ${tok}`
    else lines.push(tok)
  }
  return lines
}

export default function HeroSection() {
  const [hero, setHero] = useState<typeof defaultHero>(defaultHero)
  const ref = useRef<HTMLElement>(null)
  const lines = useMemo(() => toLines(hero.title), [hero.title])

  useEffect(() => {
    let mounted = true
    fetch("/api/public/hero")
      .then((res) => res.json())
      .then((data) => {
        if (mounted && data && data.data) setHero((prev) => ({ ...prev, ...data.data }))
      })
      .catch((err) => console.warn("Failed to fetch hero content:", err))
    return () => {
      mounted = false
    }
  }, [])

  // Cinematic intro, scroll parallax and pointer depth. All gated on motion preference.
  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        const root = ref.current
        if (!root) return

        // Intro: photo "pushes in" while the copy reveals line by line.
        const tl = gsap.timeline({ defaults: { ease: "power4.out" } })
        tl.from(".hero-img", { scale: 1.28, opacity: 0, duration: 2.6, ease: "power3.out", clearProps: "opacity" }, 0)
          .from(".hero-eyebrow", { y: 16, opacity: 0, duration: 0.6, clearProps: "all" }, 0.35)
          .from(".hero-line", { yPercent: 115, rotate: 3, duration: 1.0, stagger: 0.12, clearProps: "all" }, 0.5)
          .from(".hero-sub", { y: 20, opacity: 0, duration: 0.7, stagger: 0.1, clearProps: "all" }, "-=0.6")
          .from(".hero-cta", { y: 20, opacity: 0, duration: 0.6, stagger: 0.1, clearProps: "all" }, "-=0.5")
          .from(".hero-badge", { y: 14, opacity: 0, duration: 0.5, stagger: 0.08, clearProps: "all" }, "-=0.5")
          .from(".hero-card", { y: 60, opacity: 0, scale: 0.92, duration: 1.1, stagger: 0.18, ease: "expo.out", clearProps: "all" }, 0.9)
          .from(".hero-scroll", { opacity: 0, y: -10, duration: 0.6, clearProps: "all" }, "-=0.4")

        // Scroll: photo drifts slower than the page and gently zooms; copy lifts away.
        gsap.to(".hero-img-wrap", {
          yPercent: 16,
          scale: 1.12,
          ease: "none",
          scrollTrigger: { trigger: root, start: "top top", end: "bottom top", scrub: true },
        })
        gsap.to(".hero-copy", {
          yPercent: -8,
          opacity: 0.15,
          ease: "none",
          scrollTrigger: { trigger: root, start: "30% top", end: "bottom top", scrub: true },
        })

        // Live-tracker card: progress bar breathes between stages.
        gsap.fromTo(
          ".trk-bar",
          { scaleX: 0.34 },
          { scaleX: 0.68, duration: 2.6, ease: "sine.inOut", yoyo: true, repeat: -1, transformOrigin: "left center" }
        )

        // Pointer depth: layers move at different rates (desktop pointers only).
        const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches
        const cleanups: Array<() => void> = []
        if (fine) {
          const layers = [
            { sel: ".hero-img-inner", depth: -14 },
            { sel: ".hero-card-a", depth: 26 },
            { sel: ".hero-card-b", depth: 42 },
            { sel: ".hero-card-c", depth: 18 },
          ].map(({ sel, depth }) => ({
            depth,
            x: gsap.quickTo(sel, "x", { duration: 0.9, ease: "power3.out" }),
            y: gsap.quickTo(sel, "y", { duration: 0.9, ease: "power3.out" }),
          }))
          let r = root.getBoundingClientRect()
          const measure = () => { r = root.getBoundingClientRect() }
          root.addEventListener("pointerenter", measure)
          window.addEventListener("resize", measure)
          cleanups.push(() => { root.removeEventListener("pointerenter", measure); window.removeEventListener("resize", measure) })
          const onMove = (e: PointerEvent) => {
            const nx = (e.clientX - r.left) / r.width - 0.5
            const ny = (e.clientY - r.top) / r.height - 0.5
            layers.forEach((l) => {
              l.x(nx * l.depth)
              l.y(ny * l.depth)
            })
          }
          root.addEventListener("pointermove", onMove)
          cleanups.push(() => root.removeEventListener("pointermove", onMove))
        }
        return () => cleanups.forEach((fn) => fn())
      })
      return () => mm.revert()
    },
    { scope: ref, dependencies: [lines.join("|")], revertOnUpdate: true }
  )

  // Pin ScrollTrigger refresh once the hero image has laid out (avoids stale start/end on slow loads).
  useEffect(() => {
    const t = window.setTimeout(() => ScrollTrigger.refresh(), 600)
    return () => window.clearTimeout(t)
  }, [])

  return (
    <section ref={ref} className="relative isolate flex min-h-svh flex-col overflow-hidden bg-[#060B14] text-white">
      {/* ── Photo layer: 4K source, colour grade baked into the file (no blend modes at runtime) ── */}
      <div aria-hidden className="hero-img-wrap absolute inset-0 -z-10">
        <div className="hero-img-inner absolute -inset-y-[4%] -right-[4%] left-0 lg:left-[24%] lg:[mask-image:linear-gradient(to_right,transparent,black_32%)]">
          <Image
            src="/images/hero-drum-graded.jpg"
            alt=""
            fill
            priority
            quality={90}
            sizes="100vw"
            className="hero-img object-cover object-[50%_50%] will-change-transform"
          />
        </div>
              </div>

      {/* Legibility + depth: left scrim for copy, vignette, and a fade into the next section */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-r from-[#060B14]/80 via-[#060B14]/25 to-transparent max-lg:from-[#060B14]/70 max-lg:via-[#060B14]/50 max-lg:to-[#060B14]/35" />
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-[#060B14]/55 via-transparent to-[#060B14]" />
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 [background:radial-gradient(70%_70%_at_75%_45%,transparent_30%,rgba(6,11,20,0.35)_100%)]" />
      {/* Film grain */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 opacity-[0.035]"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")",
        }}
      />

      {/* ── Content ─────────────────────────────────────────────────────────────────────── */}
      <div className="relative mx-auto grid w-full max-w-7xl flex-1 items-center gap-10 px-4 pb-12 pt-28 sm:px-6 grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] lg:gap-6 lg:px-8 lg:pb-16 lg:pt-32">
        <div className="hero-copy min-w-0">
          <p className="hero-eyebrow inline-flex max-w-full items-center gap-3 font-mono text-[10px] tracking-[0.22em] sm:text-xs sm:tracking-[0.32em] text-sky-300">
            <span className="h-px w-10 bg-sky-300/70" aria-hidden />
            WASHLAND / LAUNDRY &amp; DRY CLEANING
          </p>

          <h1 className="mt-5 font-black uppercase leading-[0.9] tracking-[-0.045em] text-white text-[clamp(2.6rem,6.2vw,6.25rem)]" aria-label={hero.title}>
            {lines.map((line, i) => (
              <span key={line} aria-hidden className="block overflow-hidden pb-[0.08em]">
                <span
                  className={
                    "hero-line block whitespace-nowrap " +
                    (i === lines.length - 1
                      ? "bg-gradient-to-r from-white via-sky-200 to-sky-400 bg-clip-text text-transparent"
                      : "")
                  }
                >
                  {line}
                </span>
              </span>
            ))}
          </h1>

          <p className="hero-sub mt-6 text-xl font-semibold text-sky-200 sm:text-2xl">{hero.subtitle}</p>
          {hero.description && (
            <p className="hero-sub mt-3 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">{hero.description}</p>
          )}

          <div className="mt-9 flex flex-wrap items-center gap-x-4 gap-y-3">
            <Magnetic className="hero-cta">
              <Link href={hero.primaryBtnLink || "/book-service"} className={buttonStyles({ size: "lg", className: "h-14 px-8 text-base shadow-[0_10px_50px_-8px_rgba(2,132,199,0.95)]" })}>
                <CalendarCheck className="mr-2 h-5 w-5" aria-hidden />
                {hero.primaryBtnText}
              </Link>
            </Magnetic>
            <Magnetic className="hero-cta">
              <Link href="/pricing" className={buttonStyles({ variant: "outlineLight", size: "lg", className: "h-14 border-white/30 bg-white/5 px-8 text-base backdrop-blur" })}>
                Explore Pricing
                <ArrowRight className="ml-2 h-5 w-5" aria-hidden />
              </Link>
            </Magnetic>
          </div>

          <ul className="mt-9 flex flex-wrap gap-3">
            {badges.map(({ icon: Icon, value, label }) => (
              <li key={label} className="hero-badge flex items-center gap-3 rounded-full border border-white/15 bg-white/5 py-2 pl-2 pr-5 backdrop-blur">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-white" aria-hidden>
                  <Icon className="h-4 w-4" />
                </span>
                <span className="text-sm leading-tight">
                  <span className="block font-bold text-white">{value}</span>
                  <span className="block text-xs text-slate-300">{label}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Floating glass UI: shows the product, not just the photo */}
        <div className="relative hidden h-[28rem] lg:block" aria-hidden>
          <div className="hero-card hero-card-a absolute right-2 top-2 w-[19.5rem]">
            <div className="rounded-3xl border border-white/20 bg-white/10 p-5 shadow-[0_30px_80px_-20px_rgba(2,132,199,0.7)] backdrop-blur-2xl">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] tracking-[0.25em] text-sky-200">LIVE TRACKING</span>
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
                </span>
              </div>
              <p className="mt-3 text-lg font-bold text-white">Your order is being washed</p>
              <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/15">
                <div className="trk-bar h-full w-full origin-left rounded-full bg-gradient-to-r from-sky-400 to-cyan-200" />
              </div>
              <div className="mt-3 flex justify-between text-[10px] font-medium text-slate-300">
                {STEPS.map((s, i) => (
                  <span key={s} className={i <= 1 ? "text-sky-200" : ""}>
                    {s}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="hero-card hero-card-b absolute bottom-10 left-0 w-60">
            <div className="rounded-2xl border border-white/20 bg-[#060B14]/55 p-4 backdrop-blur-2xl">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/90 text-white">
                  <Sparkles className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-bold text-white">Enzyme wash</p>
                  <p className="text-xs text-slate-300">Gentle on fabric, hard on stains</p>
                </div>
              </div>
            </div>
          </div>

          <div className="hero-card hero-card-c absolute bottom-0 right-8 w-52">
            <div className="flex items-center gap-3 rounded-2xl border border-white/20 bg-white/10 px-4 py-3 backdrop-blur-2xl">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-400/90 text-[#062b1c]">
                <Check className="h-4 w-4" strokeWidth={3} />
              </span>
              <div className="leading-tight">
                <p className="text-sm font-bold text-white">Free pickup</p>
                <p className="text-xs text-slate-300">Within 12 km</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Scroll cue */}
      <div aria-hidden className="hero-scroll pointer-events-none absolute bottom-24 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-2 text-[10px] tracking-[0.3em] text-slate-400 md:flex">
        SCROLL
        <span className="relative h-10 w-px overflow-hidden bg-white/20">
          <span className="absolute inset-x-0 top-0 h-4 animate-[scrollcue_1.8s_ease-in-out_infinite] bg-sky-300" />
        </span>
      </div>

      <Marquee items={TICKER} />
    </section>
  )
}
