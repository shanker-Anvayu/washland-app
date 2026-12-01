"use client"

import { useId, useRef, useState } from "react"
import { Plus } from "lucide-react"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { cn } from "@/components/ui"

export interface FaqItem {
  question: string
  answer: string
}

/** Crisp white accordion: animated height, rotating plus, blue accent bar when open. */
export default function FaqAccordion({ items }: { items: FaqItem[] }) {
  const baseId = useId()
  const listRef = useRef<HTMLUListElement>(null)
  const [open, setOpen] = useState<Set<number>>(new Set())

  // Rows slide in from alternating sides as the list scrolls into view.
  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap.from(".faq-row", {
          y: 40,
          x: (i: number) => (i % 2 === 0 ? -30 : 30),
          opacity: 0,
          duration: 0.7,
          stagger: 0.08,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: { trigger: listRef.current, start: "top 85%", once: true },
        })
      })
      return () => mm.revert()
    },
    { scope: listRef }
  )

  const toggle = (i: number) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(i)) next.delete(i)
      else next.add(i)
      return next
    })

  return (
    <ul ref={listRef} className="mx-auto mt-12 grid max-w-5xl items-start gap-4 md:grid-cols-2">
      {items.map((f, i) => {
        const isOpen = open.has(i)
        const buttonId = `${baseId}-q-${i}`
        const panelId = `${baseId}-a-${i}`
        return (
          <li
            key={f.question}
            className={cn(
              "faq-row relative overflow-hidden rounded-2xl border shadow-sm transition-colors duration-300",
              isOpen ? "border-sky-300 bg-sky-50/70" : "border-slate-200 bg-white hover:border-sky-300"
            )}
          >
            {/* Glowing aqua accent bar */}
            <span
              aria-hidden
              className={cn(
                "absolute bottom-4 left-0 top-4 w-[3px] origin-center rounded-full bg-gradient-to-b from-sky-400 to-primary transition-transform duration-300 motion-reduce:transition-none",
                isOpen ? "scale-y-100" : "scale-y-0"
              )}
            />
            <h3>
              <button
                type="button"
                id={buttonId}
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggle(i)}
                className="flex w-full cursor-pointer items-center justify-between gap-4 rounded-2xl p-5 pl-6 text-left text-base font-semibold text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                {f.question}
                <span
                  aria-hidden
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-300 text-sky-700 transition-transform duration-300 motion-reduce:transition-none",
                    isOpen && "rotate-45 border-sky-400 bg-sky-100"
                  )}
                >
                  <Plus className="h-4 w-4" />
                </span>
              </button>
            </h3>
            <div
              id={panelId}
              role="region"
              aria-labelledby={buttonId}
              aria-hidden={!isOpen}
              className={cn(
                "grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none",
                isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
              )}
            >
              <div className="overflow-hidden">
                <p className="border-t border-slate-200 px-6 pb-5 pt-3 text-sm leading-relaxed text-slate-600">{f.answer}</p>
              </div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
