import type { HTMLAttributes, ReactNode } from "react"
import { cn } from "./cn"

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padding?: "none" | "sm" | "md" | "lg"
}

const paddings = { none: "", sm: "p-3", md: "p-5", lg: "p-8" }

export function Card({ padding = "md", className, ...rest }: CardProps) {
  return <div className={cn("rounded-xl border border-border bg-surface shadow-sm", paddings[padding], className)} {...rest} />
}

export interface CardHeaderProps {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}

export function CardHeader({ title, description, action, className }: CardHeaderProps) {
  return (
    <div className={cn("mb-4 flex items-start justify-between gap-4", className)}>
      <div>
        <h3 className="text-base font-semibold text-navy">{title}</h3>
        {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
      </div>
      {action}
    </div>
  )
}
