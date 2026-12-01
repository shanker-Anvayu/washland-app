"use client"

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Package, ClipboardList, Star, Wallet, Plus, MapPin, ArrowRight } from 'lucide-react'
import { useToast } from '@/components/ToastProvider'
import CustomerDashboardLayout from '@/components/CustomerDashboardLayout'
import OrderProgressStepper from '@/components/orders/OrderProgressStepper'
import { Card, CardHeader, EmptyState, StatCard, buttonStyles } from '@/components/ui'
import { LoadingBlock, OrderStatusBadge } from '@/components/customer/OrderParts'
import { gsap, useGSAP, MOTION_OK } from '@/lib/gsap'

interface DashboardStats {
  activeOrders: number
  totalOrders: number
  loyaltyPoints: number
  walletBalance: number
  nextPickup?: string
  nextDelivery?: string
}

interface RecentOrder {
  id: string
  orderNumber: string
  status: string
  totalAmount: number
  createdAt: string
  itemsCount: number
}

const ACTIVE_STATUSES = ['PAYMENT_PENDING', 'PENDING', 'CONFIRMED', 'IN_PROGRESS', 'READY_FOR_PICKUP']

export default function CustomerDashboardPage() {
  const router = useRouter()
  const toast = useToast()
  const [stats, setStats] = useState<DashboardStats>({
    activeOrders: 0,
    totalOrders: 0,
    loyaltyPoints: 0,
    walletBalance: 0
  })
  const [recentOrders, setRecentOrders] = useState<RecentOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [userEmail, setUserEmail] = useState('')
  const [userName, setUserName] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const email = localStorage.getItem('userEmail') || ''
    const name = localStorage.getItem('userName') || 'Customer'
    setUserEmail(email)
    setUserName(name)

    fetchDashboardData()
  }, [])

  useGSAP(() => {
    const mm = gsap.matchMedia()
    mm.add(MOTION_OK, () => {
      gsap.from('[data-reveal]', { y: 14, opacity: 0, duration: 0.45, stagger: 0.07, ease: 'power2.out' })
    })
    return () => mm.revert()
  }, { scope: rootRef, dependencies: [loading] })

  const fetchDashboardData = async () => {
    try {
      const userId = localStorage.getItem('userId')
      const userRole = localStorage.getItem('userRole')

      if (!userId || userRole !== 'CUSTOMER') {
        router.push('/auth/signin')
        return
      }

      // Fetch dashboard stats
      const statsResponse = await fetch('/api/customer/dashboard-stats', {
        headers: {
        }
      })

      if (statsResponse.ok) {
        const statsData = await statsResponse.json()
        setStats(statsData.stats)
      }

      // Fetch recent orders
      const ordersResponse = await fetch('/api/customer/recent-orders', {
        headers: {
        }
      })

      if (ordersResponse.ok) {
        const ordersData = await ordersResponse.json()
        setRecentOrders(ordersData.orders)
      }

    } catch (error) {
      console.error('Error fetching dashboard data:', error)
      toast.error('Error', 'Failed to load dashboard data')
    } finally {
      setLoading(false)
    }
  }

  const getStatusLabel = (status: string) => {
    return status.split('_').map(word =>
      word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    ).join(' ')
  }

  if (loading) {
    return (
      <CustomerDashboardLayout currentPage="dashboard" userEmail={userEmail} userName={userName}>
        <LoadingBlock label="Loading dashboard..." />
      </CustomerDashboardLayout>
    )
  }

  const activeRecent = recentOrders.find((o) => ACTIVE_STATUSES.includes(o.status))

  return (
    <CustomerDashboardLayout currentPage="dashboard" userEmail={userEmail} userName={userName}>
      <div ref={rootRef} className="max-w-6xl space-y-6">
        <div data-reveal>
          <h1 className="text-2xl font-bold text-navy sm:text-3xl">Welcome back, {userName}!</h1>
          <p className="mt-1 text-slate-500">Here&apos;s what&apos;s happening with your laundry services</p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Active Orders" value={stats.activeOrders} icon={<Package className="h-5 w-5" />} />
          <StatCard label="Total Orders" value={stats.totalOrders} icon={<ClipboardList className="h-5 w-5" />} />
          <StatCard label="Loyalty Points" value={stats.loyaltyPoints} icon={<Star className="h-5 w-5" />} />
          <StatCard label="Wallet Balance" value={`₹${stats.walletBalance}`} icon={<Wallet className="h-5 w-5" />} />
        </div>

        {activeRecent && (
          <Card data-reveal>
            <CardHeader
              title={`Order ${activeRecent.orderNumber}`}
              description={`${activeRecent.itemsCount} items • ₹${activeRecent.totalAmount}`}
              action={<OrderStatusBadge status={activeRecent.status} label={getStatusLabel(activeRecent.status)} />}
            />
            <OrderProgressStepper status={activeRecent.status} />
          </Card>
        )}

        <Card data-reveal>
          <CardHeader title="Quick Actions" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Link href="/book-service" className={buttonStyles({ size: 'lg', className: 'justify-start' })}>
              <Plus className="h-5 w-5" aria-hidden /> Book New Service
            </Link>
            <Link href="/customer/orders" className={buttonStyles({ variant: 'secondary', size: 'lg', className: 'justify-start' })}>
              <Package className="h-5 w-5" aria-hidden /> View My Orders
            </Link>
            <Link href="/customer/addresses" className={buttonStyles({ variant: 'secondary', size: 'lg', className: 'justify-start' })}>
              <MapPin className="h-5 w-5" aria-hidden /> Manage Addresses
            </Link>
            <Link href="/customer/loyalty" className={buttonStyles({ variant: 'secondary', size: 'lg', className: 'justify-start' })}>
              <Star className="h-5 w-5" aria-hidden /> View Rewards
            </Link>
          </div>
        </Card>

        <Card data-reveal padding="none">
          <div className="flex items-center justify-between border-b border-border p-5">
            <h2 className="text-lg font-semibold text-navy">Recent Orders</h2>
            <Link href="/customer/orders" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover">
              View All <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>

          {recentOrders.length === 0 ? (
            <div className="p-5">
              <EmptyState
                title="No orders yet"
                description="Book your first laundry service to get started"
                action={<Link href="/book-service" className={buttonStyles()}>Book Service Now</Link>}
              />
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {recentOrders.map((order) => (
                <li key={order.id} className="flex items-center justify-between gap-3 p-4 sm:px-5">
                  <div className="min-w-0">
                    <p className="font-semibold text-navy">{order.orderNumber}</p>
                    <p className="text-sm text-slate-500">{order.itemsCount} items • ₹{order.totalAmount}</p>
                    <p className="text-xs text-slate-400">{new Date(order.createdAt).toLocaleDateString()}</p>
                  </div>
                  <OrderStatusBadge status={order.status} label={getStatusLabel(order.status)} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </CustomerDashboardLayout>
  )
}
