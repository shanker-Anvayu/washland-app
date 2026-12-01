"use client"

import { Check, XCircle } from "lucide-react"
import { MiniDrum } from "@/components/ui/WashingMachineHero"
import { cn } from "@/components/ui/cn"

interface Step {
  key: string
  label: string
  statuses: string[]
}

// Maps the 8 real order statuses (lib/orderStatus.ts) onto 5 customer-facing stages.
const STEPS: Step[] = [
  { key: "placed", label: "Placed", statuses: ["PAYMENT_PENDING", "PENDING"] },
  { key: "confirmed", label: "Confirmed", statuses: ["CONFIRMED"] },
  { key: "process", label: "In Process", statuses: ["IN_PROGRESS"] },
  { key: "ready", label: "Ready", statuses: ["READY_FOR_PICKUP"] },
  { key: "done", label: "Delivered", statuses: ["DELIVERED", "COMPLETED"] },
]

export function stepIndexForStatus(status: string): number {
  const i = STEPS.findIndex((s) => s.statuses.includes(status))
  return i === -1 ? 0 : i
}

interface OrderProgressStepperProps {
  status: string
  className?: string
}

/**
 * Horizontal order progress. The "In Process" stage shows the animated
 * mini washing-machine drum while the order is being washed.
 */
export default function OrderProgressStepper({ status, className }: OrderProgressStepperProps) {
  if (status === "CANCELLED") {
    return (
      <div className={cn("flex items-center gap-2 rounded-lg bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800", className)}>
        <XCircle className="h-5 w-5" aria-hidden /> This order was cancelled.
      </div>
    )
  }

  const current = stepIndexForStatus(status)
  const allDone = status === "COMPLETED" || status === "DELIVERED"

  return (
    <ol className={cn("flex w-full items-start", className)} aria-label="Order progress">
      {STEPS.map((step, i) => {
        const done = allDone || i < current
        const active = !allDone && i === current
        const washing = active && step.key === "process"
        return (
          <li key={step.key} className="relative flex flex-1 flex-col items-center text-center" aria-current={active ? "step" : undefined}>
            {i > 0 && (
              <span
                aria-hidden
                className={cn("absolute left-[-50%] right-[50%] top-[18px] h-0.5", done || active ? "bg-primary" : "bg-border")}
              />
            )}
            <span
              className={cn(
                "relative z-10 flex h-9 w-9 items-center justify-center rounded-full border-2 text-xs font-semibold",
                done && "border-accent bg-accent text-white",
                active && !washing && "border-primary bg-surface text-primary ring-4 ring-primary/15",
                washing && "border-transparent bg-transparent",
                !done && !active && "border-border bg-surface text-slate-400"
              )}
            >
              {washing ? <MiniDrum size={40} /> : done ? <Check className="h-4 w-4" aria-hidden /> : i + 1}
            </span>
            <span className={cn("mt-2 text-xs font-medium sm:text-sm", active ? "text-navy" : done ? "text-slate-700" : "text-slate-400")}>
              {step.label}
            </span>
            {active && status === "PAYMENT_PENDING" && <span className="mt-0.5 text-[11px] text-warning">Payment pending</span>}
          </li>
        )
      })}
    </ol>
  )
}
