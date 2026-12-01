"use client"

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Plus, PackageOpen } from 'lucide-react'
import { useToast } from '@/components/ToastProvider'
import CustomerDashboardLayout from '@/components/CustomerDashboardLayout'
import { Button, Card, EmptyState, Select, buttonStyles } from '@/components/ui'
import { ExpandableOrderCard, LoadingBlock, PageHeader } from '@/components/customer/OrderParts'
import { ORDER_STATUS_SEQUENCE, statusLabel, type OrderStatusValue } from '@/lib/orderStatus'

interface Order {
  id: string
  orderNumber: string
  status: OrderStatusValue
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

export default function CustomerOrdersPage() {
  const router = useRouter()
  const toast = useToast()
  const [orders, setOrders] = useState<Order[]>([])
  const [filteredOrders, setFilteredOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedStatus, setSelectedStatus] = useState<string>('all')
  const [userEmail, setUserEmail] = useState('')
  const [userName, setUserName] = useState('')

  const orderStatuses = [
    { value: 'all', label: 'All Orders' },
    ...ORDER_STATUS_SEQUENCE.map((status) => ({ value: status, label: statusLabel(status) }))
  ]

  useEffect(() => {
    const email = localStorage.getItem('userEmail') || ''
    const name = localStorage.getItem('userName') || 'Customer'
    setUserEmail(email)
    setUserName(name)

    fetchOrders()
  }, [])

  useEffect(() => {
    // Filter orders based on status
    let filtered = orders
    if (selectedStatus !== 'all') {
      filtered = filtered.filter(order => order.status === selectedStatus)
    }
    setFilteredOrders(filtered)
  }, [orders, selectedStatus])

  const fetchOrders = async () => {
    try {
      const userId = localStorage.getItem('userId')
      const userRole = localStorage.getItem('userRole')

      if (!userId || userRole !== 'CUSTOMER') {
        router.push('/auth/signin')
        return
      }

      const response = await fetch('/api/customer/orders', {
        headers: {
        }
      })

      if (response.ok) {
        const data = await response.json()
        setOrders(data.orders)
      } else {
        toast.error('Error', 'Failed to fetch orders')
      }
    } catch (error) {
      console.error('Error fetching orders:', error)
      toast.error('Error', 'Failed to fetch orders')
    } finally {
      setLoading(false)
    }
  }

  const getStatusLabel = (status: OrderStatusValue) => {
    return statusLabel(status)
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
        <LoadingBlock label="Loading orders..." />
      </CustomerDashboardLayout>
    )
  }

  return (
    <CustomerDashboardLayout currentPage="orders" userEmail={userEmail} userName={userName}>
      <div className="max-w-5xl">
        <PageHeader
          title="My Orders"
          description="Track and manage your laundry orders"
          action={
            <Link href="/book-service" className={buttonStyles({ className: 'self-start' })}>
              <Plus className="mr-2 h-4 w-4" aria-hidden />
              Book New Service
            </Link>
          }
        />

        <Card className="mb-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="sm:w-60">
              <Select
                label="Filter by Status"
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
              >
                {orderStatuses.map(status => (
                  <option key={status.value} value={status.value}>
                    {status.label}
                  </option>
                ))}
              </Select>
            </div>
            <p className="text-sm text-slate-500">
              Showing {filteredOrders.length} of {orders.length} orders
            </p>
          </div>
        </Card>

        {filteredOrders.length === 0 ? (
          <EmptyState
            icon={<PackageOpen className="h-6 w-6" />}
            title={selectedStatus === 'all' ? 'No orders found' : `No ${getStatusLabel(selectedStatus as OrderStatusValue).toLowerCase()} orders`}
            description={selectedStatus === 'all'
              ? 'Book your first laundry service to get started'
              : 'Try changing the filter or book a new service'}
            action={
              <Link href="/book-service" className={buttonStyles()}>
                Book Service Now
              </Link>
            }
          />
        ) : (
          <div className="flex flex-col gap-4">
            {filteredOrders.map((order) => {
              const detailRows: Array<{ label: string; value: string }> = []
              if (order.pickupDate) detailRows.push({ label: 'Pickup Date', value: new Date(order.pickupDate).toLocaleDateString() })
              if (order.deliveryDate) detailRows.push({ label: 'Delivery Date', value: new Date(order.deliveryDate).toLocaleDateString() })
              if (order.specialInstructions) detailRows.push({ label: 'Special Instructions', value: order.specialInstructions })
              return (
                <ExpandableOrderCard
                  key={order.id}
                  order={order}
                  statusText={getStatusLabel(order.status)}
                  dateLabel="Date"
                  dateValue={new Date(order.createdAt).toLocaleDateString()}
                  detailRows={detailRows}
                  actions={
                    <>
                      <Link href={`/customer/orders/${order.id}`} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>
                        View Details
                      </Link>
                      {order.status === 'COMPLETED' && (
                        <Button size="sm" onClick={() => reorderItems(order.id)}>Reorder</Button>
                      )}
                    </>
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
