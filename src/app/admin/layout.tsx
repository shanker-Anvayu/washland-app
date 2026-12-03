"use client"

import { useEffect, useState, type ReactNode } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useSession } from "next-auth/react"

const STAFF_ROLES = ["SUPER_ADMIN", "STORE_ADMIN"]

/**
 * /admin/** pages read userRole / userEmail / userId / storeId from localStorage. A NextAuth session alone
 * (new browser, cleared storage, signed in through another route) leaves those empty and the pages used to
 * bail out with "No store selected". Before rendering any /admin page we make sure they are populated:
 * the account's assigned store (or the single Washland store) is selected automatically.
 */
async function ensureStoreContext(user: { id: string; email: string; role: string; storeId?: string | null; firstName?: string; lastName?: string }) {
  try {
    let storeId = localStorage.getItem("storeId")
    if (!storeId) {
      storeId = user.storeId || null
      if (!storeId) {
        const res = await fetch("/api/public/stores")
        const stores = await res.json()
        const list = Array.isArray(stores) ? stores : []
        const assigned = (Array.isArray((user as any).managedStores) ? (user as any).managedStores : []).map((s: any) => s?.id ?? s?.storeId)
        storeId = list.find((s: { id: string }) => assigned.includes(s.id))?.id || list[0]?.id || null
      }
      if (storeId) localStorage.setItem("storeId", String(storeId))
    }
    localStorage.setItem("userRole", user.role)
    localStorage.setItem("userEmail", user.email)
    localStorage.setItem("userId", user.id)
    if (storeId) {
      window.dispatchEvent(
        new CustomEvent("auth:session", {
          detail: { role: user.role, email: user.email, id: user.id, name: `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim(), storeId },
        })
      )
    }
  } catch {
    /* pages show their own error if the store cannot be resolved */
  }
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { data: session, status } = useSession()
  const [ctxReady, setCtxReady] = useState(false)

  const isLoginRoute = pathname === "/admin/login"

  useEffect(() => {
    if (isLoginRoute || status === "loading") return

    if (!session?.user) {
      router.replace("/auth/signin")
      return
    }

    if (!STAFF_ROLES.includes(session.user.role)) {
      router.replace("/denied")
      return
    }

    let cancelled = false
    void ensureStoreContext(session.user).then(() => {
      if (!cancelled) setCtxReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [isLoginRoute, router, session, status])

  if (isLoginRoute) {
    return <>{children}</>
  }

  if (status === "loading") {
    return <div style={{ padding: "2rem", color: "#64748b" }}>Loading...</div>
  }

  if (!session?.user || !STAFF_ROLES.includes(session.user.role)) {
    return <div style={{ padding: "2rem", color: "#64748b" }}>Redirecting...</div>
  }

  if (!ctxReady) {
    return <div style={{ padding: "2rem", color: "#64748b" }}>Loading...</div>
  }

  return <>{children}</>
}
