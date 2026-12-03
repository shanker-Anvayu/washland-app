"use client"

import { useRef, type ReactNode } from "react"
import Image from "next/image"
import Link from "next/link"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { Card, cn } from "@/components/ui"

interface AuthCardProps {
  title: ReactNode
  subtitle?: ReactNode
  /** Optional icon badge shown above the title instead of the logo. */
  icon?: ReactNode
  size?: "md" | "lg"
  children: ReactNode
  footer?: ReactNode
}

export function AuthCard({ title, subtitle, icon, size = "md", children, footer }: AuthCardProps) {
  const ref = useRef<HTMLDivElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap.from(ref.current, { opacity: 0, y: 16, duration: 0.5, ease: "power2.out" })
      })
      return () => mm.revert()
    },
    { scope: ref }
  )

  return (
    <main className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-background px-4 py-10">
      <div ref={ref} className={cn("w-full", size === "lg" ? "max-w-xl" : "max-w-md")}>
        <Card padding="lg" className="sm:p-8">
          <div className="mb-6 flex flex-col items-center text-center">
            {icon ?? (
              <Link href="/" aria-label="Washland home">
                <Image src="/logo-trimmed.png" alt="Washland" width={690} height={188} unoptimized className="h-16 w-auto object-contain" priority />
              </Link>
            )}
            <h1 className="mt-3 text-xl font-semibold text-navy">{title}</h1>
            {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
          </div>
          {children}
          {footer && <div className="mt-6 text-center text-sm text-slate-500">{footer}</div>}
        </Card>
      </div>
    </main>
  )
}

export function AuthAlert({ kind = "error", children }: { kind?: "error" | "success"; children: ReactNode }) {
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      aria-live={kind === "error" ? "assertive" : "polite"}
      className={cn(
        "rounded-lg border px-3 py-2.5 text-sm",
        kind === "error" ? "border-rose-200 bg-rose-50 text-danger" : "border-emerald-200 bg-emerald-50 text-emerald-700"
      )}
    >
      {children}
    </div>
  )
}
