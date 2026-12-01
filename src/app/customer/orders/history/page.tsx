"use client"

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { History } from 'lucide-react'
import { useToast } from '@/components/ToastProvider'
import CustomerDashboardLayout from '@/components/CustomerDashboardLayout'
import { Button, EmptyState, buttonStyles } from '@/components/ui'
import { ExpandableOrderCard, LoadingBlock, PageHeader } from '@/components/customer/OrderParts'

interface Order {
  id: string
  orderNumber: string
  status: string
  totalAmount: number
  createdAt: string
  completedAt?: string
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

export default function OrderHistoryPage() {
  const router = useRouter()
  const toast = useToast()
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [userEmail, setUserEmail] = useState('')
  const [userName, setUserName] = useState('')

  useEffect(() => {
    const email = localStorage.getItem('userEmail') || ''
    const name = localStorage.getItem('userName') || 'Customer'
    setUserEmail(email)
    setUserName(name)

    fetchOrderHistory()
  }, [])

  const fetchOrderHistory = async () => {
    try {
      const userId = localStorage.getItem('userId')
      const userRole = localStorage.getItem('userRole')

      if (!userId || userRole !== 'CUSTOMER') {
        router.push('/auth/signin')
        return
      }

      // Fetch completed and cancelled orders
      const statuses = ['COMPLETED', 'CANCELLED']
      const orderPromises = statuses.map(status =>
        fetch(`/api/customer/orders?status=${status}&limit=50`, {
          headers: {
          }
        }).then(res => res.ok ? res.json() : { orders: [] })
      )

      const results = await Promise.all(orderPromises)
      const allOrders = results.flatMap(result => result.orders || [])

      // Sort by completed date or created date (most recent first) and remove duplicates
      const uniqueOrders = allOrders
        .filter((order, index, self) =>
          index === self.findIndex(o => o.id === order.id)
        )
        .sort((a, b) => {
          const dateA = a.completedAt ? new Date(a.completedAt) : new Date(a.createdAt)
          const dateB = b.completedAt ? new Date(b.completedAt) : new Date(b.createdAt)
          return dateB.getTime() - dateA.getTime()
        })

      setOrders(uniqueOrders)
    } catch (error) {
      console.error('Error fetching order history:', error)
      toast.error('Error', 'Failed to fetch order history')
    } finally {
      setLoading(false)
    }
  }

  const getStatusLabel = (status: string) => {
    return status.split('_').map(word =>
      word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    ).join(' ')
  }

  const reorderItems = async (orderId: string) => {
    try {
      const response = await fetch('/api/customer/reorder', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ orderId })
      })

      if (response.ok) {
        await response.json()
        toast.success('Success', 'Items added to cart for reordering')
        router.push('/book-service')
      } else {
        const errorData = await response.json()
        toast.error('Error', errorData.error || 'Failed to reorder items')
      }
    } catch (error) {
      console.error('Error reordering:', error)
      toast.error('Error', 'Failed to reorder items')
    }
  }

  if (loading) {
    return (
      <CustomerDashboardLayout currentPage="orders" userEmail={userEmail} userName={userName}>
        <LoadingBlock label="Loading order history..." />
      </CustomerDashboardLayout>
    )
  }

  return (
    <CustomerDashboardLayout currentPage="orders" userEmail={userEmail} userName={userName}>
      <div className="max-w-5xl">
        <PageHeader title="Order History" description="View your completed and cancelled orders" />

        {orders.length === 0 ? (
          <EmptyState
            icon={<History className="h-6 w-6" />}
            title="No order history"
            description="Your completed orders will appear here"
            action={
              <Link href="/book-service" className={buttonStyles()}>
                Book Your First Service
              </Link>
            }
          />
        ) : (
          <div className="flex flex-col gap-4">
            {orders.map((order) => {
              const detailRows: Array<{ label: string; value: string }> = [
                { label: 'Order Date', value: new Date(order.createdAt).toLocaleDateString() },
              ]
              if (order.completedAt) detailRows.push({ label: 'Completed Date', value: new Date(order.completedAt).toLocaleDateString() })
              if (order.pickupDate) detailRows.push({ label: 'Pickup Date', value: new Date(order.pickupDate).toLocaleDateString() })
              if (order.deliveryDate) detailRows.push({ label: 'Delivery Date', value: new Date(order.deliveryDate).toLocaleDateString() })
              if (order.specialInstructions) detailRows.push({ label: 'Special Instructions', value: order.specialInstructions })
              return (
                <ExpandableOrderCard
                  key={order.id}
                  order={order}
                  statusText={getStatusLabel(order.status)}
                  dateLabel="Completed"
                  dateValue={order.completedAt ? new Date(order.completedAt).toLocaleDateString() : new Date(order.createdAt).toLocaleDateString()}
                  detailRows={detailRows}
                  actions={
                    order.status === 'COMPLETED' ? (
                      <Button size="sm" onClick={() => reorderItems(order.id)}>Reorder</Button>
                    ) : null
                  }
                />
              )
            })}
          </div>
        )}
      </div>
    </CustomerDashboardLayout>
  )
}
