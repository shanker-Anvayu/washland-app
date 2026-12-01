"use client"

import { useRef } from "react"
import Link from "next/link"
import { CalendarCheck, Phone } from "lucide-react"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { buttonStyles } from "@/components/ui"
import Magnetic from "@/components/home/fx/Magnetic"

export default function FinalCta() {
  const ref = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        // Banner rises out of 3D depth, orb drifts with scroll
        gsap.from(".cta-banner", {
          y: 90,
          scale: 0.93,
          rotationX: -14,
          opacity: 0,
          transformPerspective: 1200,
          transformOrigin: "50% 100%",
          duration: 1.1,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: { trigger: ref.current, start: "top 85%", once: true },
        })
        gsap.to(".cta-orb", {
          yPercent: 28,
          ease: "none",
          scrollTrigger: { trigger: ref.current, start: "top bottom", end: "bottom top", scrub: true },
        })
        gsap.from(".cta-item", {
          y: 26,
          opacity: 0,
          duration: 0.8,
          stagger: 0.12,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: { trigger: ref.current, start: "top 78%", once: true },
        })
      })
      return () => mm.revert()
    },
    { scope: ref }
  )

  return (
    <section ref={ref} className="relative overflow-hidden bg-[#F4F8FC] px-4 py-20 text-white sm:px-6 sm:py-28 lg:px-8" aria-labelledby="cta-heading">
      <div className="cta-banner relative mx-auto max-w-5xl overflow-hidden rounded-[2.5rem] border border-sky-300/40 bg-gradient-to-br from-sky-500 to-blue-700 px-6 py-16 text-center shadow-[0_30px_80px_-30px_rgba(2,132,199,0.6)] sm:px-12 sm:py-20">
        <div aria-hidden className="cta-orb pointer-events-none absolute -top-32 left-1/2 h-[26rem] w-[26rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(255,255,255,0.22),transparent)]" />
        <div className="relative">
          <h2 id="cta-heading" className="cta-item mx-auto max-w-3xl text-[clamp(2.1rem,5.2vw,4.25rem)] font-black leading-[0.98] tracking-[-0.04em] text-white">
            Ready to Experience Premium Cleaning?
          </h2>
          <p className="cta-item mx-auto mt-5 max-w-xl text-lg text-sky-50">Join thousands of satisfied customers. Book your first service today!</p>
          <div className="cta-item mt-10 flex flex-wrap justify-center gap-x-4 gap-y-2">
            <Magnetic>
              <Link href="/book-service" className={buttonStyles({ variant: "light", size: "lg", className: "h-14 px-8 text-base" })}>
                <CalendarCheck className="mr-2 h-5 w-5" aria-hidden />
                Book Service Now
              </Link>
            </Magnetic>
            <Magnetic>
              <a href="tel:+919888477748" className={buttonStyles({ variant: "outlineLight", size: "lg", className: "h-14 px-8 text-base" })}>
                <Phone className="mr-2 h-5 w-5" aria-hidden />
                Call +91 98884 77748
              </a>
            </Magnetic>
            <Magnetic>
              <Link href="/auth/signup" className={buttonStyles({ variant: "outlineLight", size: "lg", className: "h-14 px-8 text-base" })}>
                Sign Up Now
              </Link>
            </Magnetic>
          </div>
        </div>
      </div>
    </section>
  )
}
