"use client"

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { PackageOpen } from 'lucide-react'
import { useToast } from '@/components/ToastProvider'
import CustomerDashboardLayout from '@/components/CustomerDashboardLayout'
import OrderProgressStepper from '@/components/orders/OrderProgressStepper'
import { EmptyState, buttonStyles } from '@/components/ui'
import { ExpandableOrderCard, LoadingBlock, PageHeader } from '@/components/customer/OrderParts'
import { gsap, useGSAP, MOTION_OK } from '@/lib/gsap'

interface Order {
  id: string
  orderNumber: string
  status: string
  totalAmount: number
  createdAt: string
  itemsCount: number
  items: OrderItem[]
  store: {
    name: string
    city: string
  }
  pickupDate?: string
  deliveryDate?: string
  specialInstructions?: string
  paymentStatus: string
  pickupRider?: {
    firstName: string
    lastName: string
    phone: string
  }
  deliveryRider?: {
    firstName: string
    lastName: string
    phone: string
  }
}

interface OrderItem {
  id: string
  quantity: number
  price: number
  service: {
    name: string
    description?: string
  }
  notes?: string
}

export default function CurrentOrdersPage() {
  const router = useRouter()
  const toast = useToast()
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [userEmail, setUserEmail] = useState('')
  const [userName, setUserName] = useState('')
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const email = localStorage.getItem('userEmail') || ''
    const name = localStorage.getItem('userName') || 'Customer'
    setUserEmail(email)
    setUserName(name)

    fetchCurrentOrders()
  }, [])

  useGSAP(() => {
    const mm = gsap.matchMedia()
    mm.add(MOTION_OK, () => {
      gsap.from('[data-order-card]', { y: 16, opacity: 0, duration: 0.4, stagger: 0.06, ease: 'power2.out' })
    })
    return () => mm.revert()
  }, { scope: listRef, dependencies: [loading, orders.length] })

  const fetchCurrentOrders = async () => {
    try {
      const userId = localStorage.getItem('userId')
      const userRole = localStorage.getItem('userRole')

      if (!userId || userRole !== 'CUSTOMER') {
        router.push('/auth/signin')
        return
      }

      // Fetch orders that are not completed or cancelled
      const statuses = ['PAYMENT_PENDING', 'PENDING', 'CONFIRMED', 'IN_PROGRESS', 'READY_FOR_PICKUP', 'DELIVERED']
      const orderPromises = statuses.map(status =>
        fetch(`/api/customer/orders?status=${status}&limit=50`, {
          headers: {
          }
        }).then(res => res.ok ? res.json() : { orders: [] })
      )

      const results = await Promise.all(orderPromises)
      const allOrders = results.flatMap(result => result.orders || [])

      // Sort by created date (most recent first) and remove duplicates
      const uniqueOrders = allOrders
        .filter((order, index, self) =>
          index === self.findIndex(o => o.id === order.id)
        )
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

      setOrders(uniqueOrders)
    } catch (error) {
      console.error('Error fetching current orders:', error)
      toast.error('Error', 'Failed to fetch current orders')
    } finally {
      setLoading(false)
    }
  }

  const getStatusLabel = (status: string) => {
    return status.split('_').map(word =>
      word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    ).join(' ')
  }

  const getStatusDescription = (status: string) => {
    switch (status) {
      case 'PAYMENT_PENDING': return 'Awaiting payment confirmation'
      case 'PENDING': return 'Your order is being reviewed'
      case 'CONFIRMED': return 'Order confirmed, preparing for pickup'
      case 'IN_PROGRESS': return 'Your clothes are being cleaned'
      case 'READY_FOR_PICKUP': return 'Ready for pickup at the store'
      case 'DELIVERED': return 'Delivered to your address'
      default: return 'Order in progress'
    }
  }

  if (loading) {
    return (
      <CustomerDashboardLayout currentPage="orders" userEmail={userEmail} userName={userName}>
        <LoadingBlock label="Loading current orders..." />
      </CustomerDashboardLayout>
    )
  }

  return (
    <CustomerDashboardLayout currentPage="orders" userEmail={userEmail} userName={userName}>
      <div className="max-w-5xl">
        <PageHeader title="Current Orders" description="Track your active laundry orders" />

        {orders.length === 0 ? (
          <EmptyState
            icon={<PackageOpen className="h-6 w-6" />}
            title="No current orders"
            description="Your active orders will appear here"
            action={
              <Link href="/book-service" className={buttonStyles()}>
                Book New Service
              </Link>
            }
          />
        ) : (
          <div ref={listRef} className="flex flex-col gap-4">
            {orders.map((order) => {
              const detailRows: Array<{ label: string; value: string }> = []
              if (order.pickupDate) detailRows.push({ label: 'Pickup Date', value: new Date(order.pickupDate).toLocaleDateString() })
              if (order.deliveryDate) detailRows.push({ label: 'Delivery Date', value: new Date(order.deliveryDate).toLocaleDateString() })
              if (order.pickupRider) detailRows.push({ label: 'Pickup Rider', value: `${order.pickupRider.firstName} ${order.pickupRider.lastName} (${order.pickupRider.phone})` })
              if (order.deliveryRider) detailRows.push({ label: 'Delivery Rider', value: `${order.deliveryRider.firstName} ${order.deliveryRider.lastName} (${order.deliveryRider.phone})` })
              if (order.specialInstructions) detailRows.push({ label: 'Special Instructions', value: order.specialInstructions })
              return (
                <ExpandableOrderCard
                  key={order.id}
                  order={order}
                  statusText={getStatusLabel(order.status)}
                  description={getStatusDescription(order.status)}
                  dateLabel="Ordered"
                  dateValue={new Date(order.createdAt).toLocaleDateString()}
                  detailRows={detailRows}
                  progress={<OrderProgressStepper status={order.status} />}
                />
              )
            })}
          </div>
        )}
      </div>
    </CustomerDashboardLayout>
  )
}
