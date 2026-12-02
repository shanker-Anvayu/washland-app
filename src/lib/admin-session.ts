"use client"

import { signIn } from "next-auth/react"

export type AdminLoginResult =
  | { ok: true; role: string; storeId: string; storeName: string }
  | { ok: false; error: string }

interface StoreLite {
  id: string
}

/**
 * Staff sign-in used by /washland/login.
 *
 * The /admin/* and /washland/* pages read `userRole`, `userEmail`, `userId` and `storeId` from localStorage
 * (set by the store-login flow). Signing in through NextAuth alone left those empty, which produced
 * "No store selected. Please login again." for store staff. This helper does the whole thing:
 * it picks the store automatically (Washland is a single-store business, so the first store the account
 * can access is used), verifies access through /api/admin/store-login, creates the NextAuth session and
 * populates localStorage exactly like /admin/login does.
 */
export async function loginToStore(email: string, password: string, preferredStoreId?: string): Promise<AdminLoginResult> {
  let stores: StoreLite[] = []
  try {
    const res = await fetch("/api/public/stores")
    const data = await res.json()
    stores = Array.isArray(data) ? data : []
  } catch {
    return { ok: false, error: "Unable to load stores. Please check your connection." }
  }
  if (stores.length === 0) return { ok: false, error: "No store is set up yet. Please contact your administrator." }

  const ordered = preferredStoreId ? [...stores].sort((a) => (a.id === preferredStoreId ? -1 : 1)) : stores

  let lastError = "Invalid email or password"
  for (const store of ordered) {
    const response = await fetch("/api/admin/store-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, storeId: store.id }),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      lastError = data?.error || lastError
      // Wrong credentials or a deactivated account will fail for every store; only keep trying on access errors.
      if (data?.type !== "store_access_denied") break
      continue
    }

    const result = await signIn("credentials", { email, password, redirect: false })
    if (!result || result.error) return { ok: false, error: "Login session could not be created. Please try again." }

    localStorage.setItem("userRole", data.user.role)
    localStorage.setItem("userEmail", data.user.email)
    localStorage.setItem("storeId", String(data.storeId))
    localStorage.setItem("userId", data.user.id)
    window.dispatchEvent(
      new CustomEvent("auth:session", {
        detail: {
          role: data.user.role,
          email: data.user.email,
          id: data.user.id,
          name: `${data.user.firstName} ${data.user.lastName}`,
          storeId: data.storeId,
          storeName: data.storeName,
        },
      })
    )
    return { ok: true, role: data.user.role, storeId: String(data.storeId), storeName: data.storeName }
  }
  return { ok: false, error: lastError }
}
