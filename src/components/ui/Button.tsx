import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react"
import { Loader2 } from "lucide-react"
import { cn } from "./cn"

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "light" | "outlineLight"
export type ButtonSize = "sm" | "md" | "lg"

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  leftIcon?: ReactNode
  rightIcon?: ReactNode
}

const variants: Record<ButtonVariant, string> = {
  primary: "bg-primary text-white hover:bg-primary-hover focus-visible:outline-primary",
  secondary: "bg-surface text-navy border border-border hover:bg-background focus-visible:outline-primary",
  ghost: "bg-transparent text-navy hover:bg-slate-100 focus-visible:outline-primary",
  danger: "bg-danger text-white hover:bg-rose-700 focus-visible:outline-danger",
  // For dark or colored backgrounds (hero banners, CTA bands).
  light: "bg-white text-navy hover:bg-slate-100 focus-visible:outline-white",
  outlineLight: "border border-white bg-transparent text-white hover:bg-white/10 focus-visible:outline-white",
}

const sizes: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-sm gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
  lg: "h-12 px-6 text-base gap-2",
}

/** Class string for styling a <Link>/<a> like a Button. */
export function buttonStyles({ variant = "primary", size = "md", className }: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn(
    "inline-flex items-center justify-center rounded-lg font-medium transition-colors cursor-pointer",
    "focus-visible:outline-2 focus-visible:outline-offset-2",
    variants[variant],
    sizes[size],
    className
  )
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading = false, leftIcon, rightIcon, className, disabled, children, type = "button", ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        "inline-flex items-center justify-center rounded-lg font-medium transition-colors cursor-pointer",
        "focus-visible:outline-2 focus-visible:outline-offset-2",
        "disabled:opacity-50 disabled:cursor-not-allowed",
        variants[variant],
        sizes[size],
        className
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : leftIcon}
      {children}
      {!loading && rightIcon}
    </button>
  )
})
