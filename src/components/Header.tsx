"use client"

import Link from 'next/link'
import Image from 'next/image'
import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useSession, signOut as nextAuthSignOut } from 'next-auth/react'
import { CalendarDays, LayoutDashboard, LogIn, LogOut, Mail, MapPin, Menu, MessageCircle, Tag, X } from 'lucide-react'
import { cn } from '@/components/ui/cn'

const WHATSAPP_URL = 'https://api.whatsapp.com/send/?phone=919888477748&text&type=phone_number&app_absent=0'

// Public storefront routes get the dark floating-pill header.
const PUBLIC_ROUTES = ['/', '/pricing', '/book-service', '/locations', '/contact']

export default function Header() {
  const { data: session } = useSession()
  const router = useRouter()
  const pathname = usePathname()
  const [localRole, setLocalRole] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const isLoggedIn = Boolean(session || localRole)

  // Check localStorage on mount and set up storage listener
  useEffect(() => {
    // Initial check
    const storedRole = localStorage.getItem('userRole')
    setLocalRole(storedRole)

    // Listen for storage changes (when localStorage is updated in other tabs)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'userRole') {
        setLocalRole(e.newValue)
      }
    }

    // Listen for custom auth events (when localStorage is updated in same tab)
    const handleAuthEvent = (e: CustomEvent) => {
      const detail = e.detail
      if (detail?.role) {
        setLocalRole(String(detail.role))
      } else if (detail === null) {
        setLocalRole(null)
      }
    }

    window.addEventListener('storage', handleStorageChange as EventListener)
    window.addEventListener('auth:session', handleAuthEvent as EventListener)

    return () => {
      window.removeEventListener('storage', handleStorageChange as EventListener)
      window.removeEventListener('auth:session', handleAuthEvent as EventListener)
    }
  }, [])

  // Keep localRole in sync with NextAuth session changes
  useEffect(() => {
    if (session?.user?.role) {
      setLocalRole(session.user.role as string)
    } else if (session === null && !localStorage.getItem('userRole')) {
      setLocalRole(null)
    }
  }, [session])

  // Check if user should see public navigation (not logged in or customer role)
  const shouldShowPublicNav = () => {
    const rawRole = (session?.user?.role ?? localRole ?? '') as string
    const role = rawRole.toString().trim().toLowerCase()

    // Show public nav if:
    // 1. No session and no local role (not logged in)
    // 2. Role is customer/user
    return !session && !localRole || role === 'customer' || role === 'user'
  }

  function handleSignOut() {
    // Always clear legacy/local storage and component state so UI updates immediately
    try {
      localStorage.removeItem('userRole')
      localStorage.removeItem('storeId')
    } catch (e) {
      // ignore if localStorage is unavailable for some reason
    }
    setLocalRole(null)

    if (session) {
      // NextAuth sign out (will redirect to callbackUrl)
      nextAuthSignOut({ callbackUrl: '/' })
      return
    }

    // fallback local-only sign-out
    router.push('/')
  }

  function openDashboard() {
    // prefer NextAuth session role when available, fallback to localRole
    const rawRole = (session?.user?.role ?? localRole ?? '') as string
    const role = rawRole.toString().trim().toLowerCase()

    // map a variety of possible role name formats to dashboard routes
    const routeMap: Record<string, string> = {
      // admin roles
      'super_admin': '/admin/dashboard',
      'super-admin': '/admin/dashboard',
      'superadmin': '/admin/dashboard',
      'super admin': '/admin/dashboard',
      'washland': '/admin/dashboard',

      'franchise_admin': '/admin/dashboard',
      'franchise-admin': '/admin/dashboard',
      'franchiseadmin': '/admin/dashboard',
      'franchise': '/admin/dashboard',

      'store_admin': '/admin/dashboard',
      'store-admin': '/admin/dashboard',
      'storeadmin': '/admin/dashboard',
      'store': '/admin/dashboard',
      'admin': '/admin/dashboard',

      // customer
      'customer': '/customer/dashboard',

      // rider
      'rider': '/rider/dashboard'
    }

    if (role && routeMap[role]) {
      router.push(routeMap[role])
      return
    }

    // If session exists but no known role, route to a sensible default.
    // Prefer a signed-in landing; fallback to signin page for unknown/anonymous.
    if (session) {
      // default for signed-in users without a mapped role
      router.push('/')
      return
    }

    router.push('/auth/signin')
  }

  const showPublicNav = shouldShowPublicNav()
  const closeMenu = () => setMenuOpen(false)

  // Dark floating glass pill on the public storefront; crisp light bar everywhere else (customer, auth, admin...).
  const dark = PUBLIC_ROUTES.includes(pathname)
  const overlayHome = dark && pathname === '/' // hero canvas flows behind the pill

  const navLink = dark
    ? 'inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white cursor-pointer'
    : 'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-navy transition-colors hover:bg-slate-100 cursor-pointer'
  const navIcon = dark ? 'h-4 w-4 text-slate-400' : 'h-4 w-4 text-slate-500'
  const bookNow = dark
    ? 'inline-flex items-center gap-2 rounded-full bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 shadow-[0_0_24px_rgba(56,189,248,0.45)] transition-colors hover:bg-sky-400'
    : 'inline-flex items-center gap-2 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover'
  const whatsapp = dark
    ? 'inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2 text-sm font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20'
    : 'inline-flex items-center gap-2 rounded-lg border border-accent/40 bg-emerald-50 px-3.5 py-2 text-sm font-medium text-emerald-800 transition-colors hover:bg-emerald-100'

  const publicLinks = showPublicNav && (
    <>
      {dark && !isLoggedIn && (
        <>
          <Link href="/locations" className={navLink} onClick={closeMenu}>
            <MapPin className={navIcon} aria-hidden />
            Locations
          </Link>
          <Link href="/contact" className={navLink} onClick={closeMenu}>
            <Mail className={navIcon} aria-hidden />
            Contact
          </Link>
        </>
      )}
      <Link href="/book-service" className={bookNow} onClick={closeMenu}>
        <CalendarDays className="h-4 w-4" aria-hidden />
        Book Now
      </Link>
      <a
        href={WHATSAPP_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={whatsapp}
        onClick={closeMenu}
      >
        <MessageCircle className="h-4 w-4" aria-hidden />
        Book via WhatsApp
      </a>
    </>
  )

  const authLinks = (
    <>
      {isLoggedIn && (
        <button type="button" onClick={() => { closeMenu(); openDashboard() }} className={navLink}>
          <LayoutDashboard className={navIcon} aria-hidden />
          Dashboard
        </button>
      )}
      {isLoggedIn ? (
        <button type="button" onClick={() => { closeMenu(); handleSignOut() }} className={navLink}>
          <LogOut className={navIcon} aria-hidden />
          Sign out
        </button>
      ) : (
        <Link href="/auth/signin" className={navLink} onClick={closeMenu}>
          <LogIn className={navIcon} aria-hidden />
          Sign in
        </Link>
      )}
    </>
  )

  const logo = (
    <Link
      href="/"
      className={cn('flex shrink-0 items-center', dark && 'rounded-full bg-white px-3 py-1.5 shadow-sm ring-1 ring-white/20 shadow-[0_0_18px_rgba(56,189,248,0.28)]')}
      aria-label="Washland home"
    >
      {/* logo-trimmed.png is the artwork cropped to its bounds (the original had ~50% empty canvas), so it fills the pill.
          Served as-is (no re-encode) so it stays crisp on retina screens. */}
      <Image src="/logo-trimmed.png" alt="Washland Logo" width={690} height={188} unoptimized className={cn('w-auto', dark ? 'h-9 sm:h-[3.1rem]' : 'h-10 sm:h-12')} priority />
    </Link>
  )

  const toggle = (
    <button
      type="button"
      className={cn(
        'inline-flex h-10 w-10 cursor-pointer items-center justify-center md:hidden',
        dark ? 'rounded-full text-slate-200 hover:bg-white/10' : 'rounded-lg text-navy hover:bg-slate-100'
      )}
      aria-label={menuOpen ? 'Close menu' : 'Open menu'}
      aria-expanded={menuOpen}
      onClick={() => setMenuOpen((v) => !v)}
    >
      {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
    </button>
  )

  if (dark) {
    return (
      // Zero-height sticky shell on the home page so the hero flows behind the pill; reserves its height elsewhere.
      <header className={cn('pointer-events-none sticky top-0 z-50', overlayHome ? 'h-0' : 'h-[6rem]')}>
        <div className="relative px-4 pt-4">
          <div className="pointer-events-auto relative mx-auto max-w-6xl">
            <div className="flex h-[4.75rem] items-center justify-between gap-4 rounded-full border border-white/10 bg-[#060B14]/75 px-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-xl sm:px-6">
              {logo}

              {/* Desktop nav */}
              <nav className="hidden items-center gap-1.5 md:flex" aria-label="Main">
                {publicLinks}
                <span className="mx-1 h-6 w-px bg-white/10" aria-hidden />
                {authLinks}
              </nav>

              {toggle}
            </div>

            {/* Mobile drawer */}
            <nav
              aria-label="Mobile"
              className={cn(
                'absolute inset-x-0 top-full mt-2 flex-col items-stretch gap-2 rounded-3xl border border-white/10 bg-[#060B14]/90 p-3 shadow-[0_8px_32px_rgba(0,0,0,0.5)] backdrop-blur-xl md:hidden',
                menuOpen ? 'flex' : 'hidden'
              )}
            >
              {publicLinks}
              {authLinks}
            </nav>
          </div>
        </div>
      </header>
    )
  }

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-[4.5rem] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {logo}

        {/* Desktop nav */}
        <nav className="hidden items-center gap-2 md:flex" aria-label="Main">
          {publicLinks}
          <span className="mx-1 h-6 w-px bg-border" aria-hidden />
          {authLinks}
        </nav>

        {toggle}
      </div>

      {/* Mobile menu */}
      <nav
        aria-label="Mobile"
        className={cn('border-t border-slate-200 bg-white px-4 py-3 md:hidden', menuOpen ? 'flex flex-col items-stretch gap-2' : 'hidden')}
      >
        {publicLinks}
        {authLinks}
      </nav>
    </header>
  )
}
