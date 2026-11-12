"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import CouponAdminShell from "@/components/coupons/CouponAdminShell"
import CouponForm, { emptyCouponForm } from "@/components/coupons/CouponForm"
import { useToast } from "@/components/ToastProvider"

export default function NewCouponPage() {
  const router = useRouter()
  const toast = useToast()

  return (
    <CouponAdminShell>
      <Link href="/washland/coupons" style={{ color: "#1e40af", fontSize: "0.9rem" }}>
        ← All coupons
      </Link>
      <h1 style={{ margin: "0.5rem 0 1.5rem", fontSize: "2rem", color: "#111827" }}>New Coupon</h1>
      <CouponForm
        initial={emptyCouponForm}
        submitLabel="Create Coupon"
        onSubmit={async (payload) => {
          const res = await fetch("/api/admin/coupons", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
          const data = await res.json().catch(() => ({}))
          if (!res.ok) return { ok: false, fields: data.fields, error: data.error }
          toast.success("Coupon created", `${data.coupon.code} is ready to use.`)
          router.push(`/washland/coupons/${data.coupon.id}`)
          return { ok: true }
        }}
      />
    </CouponAdminShell>
  )
}
