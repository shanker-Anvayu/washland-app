/**
 * Where to send a customer after sign-in / sign-up (e.g. back to /book-service with their saved cart).
 * Only same-site relative paths are accepted, so this can't be used as an open redirect.
 */
export function readSafeNext(search: string = typeof window !== "undefined" ? window.location.search : ""): string | null {
  const value = new URLSearchParams(search).get("next")
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\") || value.startsWith("/api")) return null
  return value
}
