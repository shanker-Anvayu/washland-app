"use client"

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'

/**
 * Off-canvas sidebar for the admin portals on phones / small tablets (< 1024px).
 *
 * Layout is CSS-driven (see `.admin-shell` rules in globals.css), so the first paint is already correct on a phone —
 * no JS width detection, no desktop-layout flash. This hook only tracks the open state:
 * closes on navigation and Escape, and locks <html> + <body> scrolling while the drawer is open.
 */
export function useAdminDrawer() {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    // Only lock scrolling when the drawer actually overlays the page (mobile breakpoint).
    const mobile = window.matchMedia('(max-width: 1023px)').matches
    const html = document.documentElement.style.overflow
    const body = document.body.style.overflow
    if (mobile) {
      document.documentElement.style.overflow = 'hidden'
      document.body.style.overflow = 'hidden'
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.documentElement.style.overflow = html
      document.body.style.overflow = body
    }
  }, [open])

  return { open, setOpen }
}

/** "☰ Menu" bar shown at the top of the content area on small screens only. */
export function AdminMenuButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="admin-menu-btn"
      aria-label={open ? 'Close menu' : 'Open menu'}
      aria-expanded={open}
      aria-controls="admin-sidebar"
      onClick={onToggle}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      Menu
    </button>
  )
}

export function AdminDrawerBackdrop({ onClose }: { onClose: () => void }) {
  return <div className="admin-backdrop" aria-hidden="true" onClick={onClose} />
}
