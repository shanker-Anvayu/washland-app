import type { ReactNode } from "react"
import { ArrowDownRight, ArrowUpRight } from "lucide-react"
import { cn } from "./cn"
import { Card } from "./Card"

export interface StatCardProps {
  label: string
  value: ReactNode
  icon?: ReactNode
  /** Short change note, e.g. "+12% vs last week". */
  change?: string
  trend?: "up" | "down" | "flat"
  className?: string
}

export function StatCard({ label, value, icon, change, trend = "flat", className }: StatCardProps) {
  const trendColor = trend === "up" ? "text-accent" : trend === "down" ? "text-danger" : "text-slate-500"
  return (
    <Card className={className}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-1 text-2xl font-semibold text-navy">{value}</p>
        </div>
        {icon && (
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-50 text-primary" aria-hidden>
            {icon}
          </span>
        )}
      </div>
      {change && (
        <p className={cn("mt-3 flex items-center gap-1 text-xs font-medium", trendColor)}>
          {trend === "up" && <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />}
          {trend === "down" && <ArrowDownRight className="h-3.5 w-3.5" aria-hidden />}
          {change}
        </p>
      )}
    </Card>
  )
}
