"use client"

import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  CalendarPlus, Clock, History, LayoutDashboard, LogOut, MapPin, Package,
  ShoppingCart, Star, User, Users, Wallet, Repeat,
} from 'lucide-react'
import { useToast } from '@/components/ToastProvider'
import { cn } from '@/components/ui/cn'

interface CustomerDashboardLayoutProps {
  children: React.ReactNode
  currentPage?: string
  userEmail?: string
  userName?: string
}

const NAV = [
  { label: 'Dashboard', href: '/customer/dashboard', icon: LayoutDashboard },
  { label: 'My Orders', href: '/customer/orders', icon: Package },
  { label: 'Current Orders', href: '/customer/orders/current', icon: Clock },
  { label: 'Order History', href: '/customer/orders/history', icon: History },
  { label: 'Book Service', href: '/book-service', icon: CalendarPlus },
  { label: 'My Cart', href: '/customer/cart', icon: ShoppingCart },
  { label: 'My Subscriptions', href: '/customer/subscriptions', icon: Repeat },
  { label: 'My Addresses', href: '/customer/addresses', icon: MapPin },
  { label: 'My Profile', href: '/customer/profile', icon: User },
  { label: 'Loyalty Points', href: '/customer/loyalty', icon: Star },
  { label: 'Refer Friends', href: '/customer/referrals', icon: Users },
  { label: 'My Wallet', href: '/customer/wallet', icon: Wallet },
]

export default function CustomerDashboardLayout({
  children,
  currentPage = 'dashboard',
  userEmail,
  userName
}: CustomerDashboardLayoutProps) {
  const router = useRouter()
  const pathname = usePathname()
  const toast = useToast()
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  const checkAuth = useCallback(() => {
    const userRole = localStorage.getItem('userRole')
    const userId = localStorage.getItem('userId')
    const storedEmail = localStorage.getItem('userEmail')

    if (userRole !== 'CUSTOMER') {
      toast.error('Access Denied', 'Customer access required')
      router.push('/auth/signin')
      return
    }

    if (!userId) {
      toast.error('Authentication Required', 'Please sign in to continue')
      router.push('/auth/signin')
      return
    }

    setUser({
      id: userId,
      email: storedEmail || userEmail,
      name: userName || 'Customer'
    })
    setLoading(false)
  }, [router, userEmail, userName]) // Remove toast from dependencies

  useEffect(() => {
    checkAuth()
  }, []) // Only run once on mount

  const handleSignOut = useCallback(() => {
    localStorage.removeItem('userRole')
    localStorage.removeItem('userId')
    localStorage.removeItem('userEmail')
    window.dispatchEvent(new CustomEvent('auth:session', { detail: null }))
    toast.success('Signed Out', 'You have been successfully signed out.')
    router.push('/')
  }, [toast, router])

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-background">
        <div className="text-center">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-border border-t-primary" />
          <p className="text-slate-500">Loading...</p>
        </div>
      </div>
    )
  }

  const isActive = (href: string) => pathname === href

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-background lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-border bg-surface lg:block">
        <div className="sticky top-16 flex max-h-[calc(100vh-4rem)] flex-col overflow-y-auto p-4">
          <div className="mb-4 rounded-xl bg-slate-50 p-3">
            <p className="truncate text-sm font-semibold text-navy">{user?.name}</p>
            {user?.email && <p className="truncate text-xs text-slate-500">{user.email}</p>}
          </div>
          <nav className="flex flex-col gap-1" aria-label="Customer">
            {NAV.map(({ label, href, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={isActive(href) ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive(href) ? 'bg-sky-50 text-primary' : 'text-slate-600 hover:bg-slate-100 hover:text-navy'
                )}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </Link>
            ))}
          </nav>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-4 flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-rose-50 hover:text-danger"
          >
            <LogOut className="h-4 w-4" aria-hidden /> Sign out
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Mobile / tablet tab bar */}
        <nav className="flex gap-1 overflow-x-auto border-b border-border bg-surface px-3 py-2 lg:hidden" aria-label="Customer">
          {NAV.map(({ label, href, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={isActive(href) ? 'page' : undefined}
              className={cn(
                'flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium whitespace-nowrap',
                isActive(href) ? 'bg-primary text-white' : 'text-slate-600 hover:bg-slate-100'
              )}
            >
              <Icon className="h-4 w-4" aria-hidden />
              {label}
            </Link>
          ))}
          <button
            type="button"
            onClick={handleSignOut}
            className="flex shrink-0 cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium whitespace-nowrap text-slate-600 hover:bg-rose-50 hover:text-danger"
          >
            <LogOut className="h-4 w-4" aria-hidden /> Sign out
          </button>
        </nav>

        <main className="mx-auto w-full max-w-6xl p-4 sm:p-6 lg:p-8" data-page={currentPage}>
          {children}
        </main>
      </div>
    </div>
  )
}
