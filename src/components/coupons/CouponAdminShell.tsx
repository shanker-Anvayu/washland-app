"use client"

import type { ReactNode } from "react"
import { useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import DashboardLayout from "@/components/DashboardLayout"

/**
 * HQ shell for coupon pages.
 * Uses the NextAuth session (not localStorage): the /washland layout already
 * guarantees a SUPER_ADMIN session before rendering, and the coupon APIs enforce
 * SUPER_ADMIN again server-side. (localStorage-based HQ pages lose their role on a
 * full page reload because AuthProvider clears it while the session is loading.)
 */
export default function CouponAdminShell({ children }: { children: ReactNode }) {
  const router = useRouter()
  const { data: session } = useSession()
  const userRole = session?.user?.role ? String(session.user.role) : ""
  const userEmail = session?.user?.email ?? ""
  const ready = userRole === "SUPER_ADMIN"

  const handleSignOut = () => {
    localStorage.removeItem("userRole")
    localStorage.removeItem("userEmail")
    window.dispatchEvent(new CustomEvent("auth:session", { detail: null }))
    router.push("/")
  }

  if (!ready) return null

  return (
    <DashboardLayout userRole={userRole} userName="Washland Admin" userEmail={userEmail} onSignOut={handleSignOut}>
      <div style={{ maxWidth: "1200px", margin: "0 auto" }}>{children}</div>
    </DashboardLayout>
  )
}

export const couponStyles = {
  card: { background: "white", border: "1px solid #e5e7eb", borderRadius: "0.75rem", padding: "1.5rem", boxShadow: "0 1px 3px rgba(0,0,0,0.06)" },
  input: { width: "100%", padding: "0.55rem 0.7rem", border: "1px solid #d1d5db", borderRadius: "0.5rem", fontSize: "0.95rem", boxSizing: "border-box" as const },
  label: { display: "block", fontSize: "0.85rem", fontWeight: 500, color: "#374151", marginBottom: "0.3rem" },
  error: { color: "#b91c1c", fontSize: "0.8rem", marginTop: "0.25rem" },
  primaryBtn: { background: "#1e40af", color: "white", border: "none", borderRadius: "0.5rem", padding: "0.6rem 1.1rem", fontWeight: 600, cursor: "pointer" },
  secondaryBtn: { background: "white", color: "#374151", border: "1px solid #d1d5db", borderRadius: "0.5rem", padding: "0.6rem 1.1rem", fontWeight: 500, cursor: "pointer" },
  dangerBtn: { background: "white", color: "#b91c1c", border: "1px solid #fecaca", borderRadius: "0.5rem", padding: "0.6rem 1.1rem", fontWeight: 500, cursor: "pointer" },
}

export const statusColors: Record<string, { bg: string; fg: string }> = {
  ACTIVE: { bg: "#dcfce7", fg: "#166534" },
  SCHEDULED: { bg: "#e0f2fe", fg: "#075985" },
  INACTIVE: { bg: "#f3f4f6", fg: "#4b5563" },
  EXPIRED: { bg: "#fef3c7", fg: "#92400e" },
  DELETED: { bg: "#fee2e2", fg: "#991b1b" },
}

export function describeCoupon(c: { discountType: string; value: number; maxDiscount: number | null; minOrderValue: number | null }) {
  const base = c.discountType === "PERCENTAGE" ? `${c.value}% off` : `₹${c.value.toFixed(2)} off`
  const cap = c.discountType === "PERCENTAGE" && c.maxDiscount !== null ? ` (max ₹${c.maxDiscount.toFixed(2)})` : ""
  const min = c.minOrderValue ? ` · min order ₹${c.minOrderValue.toFixed(2)}` : ""
  return base + cap + min
}
