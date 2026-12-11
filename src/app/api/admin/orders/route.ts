import { NextRequest, NextResponse } from 'next/server'
import { requireAdminHybrid } from '@/lib/hybrid-auth'
import { prisma } from '@/lib/prisma'
import { OrderStatus, PaymentStatus, Prisma } from '@prisma/client'
import { logActivity } from '@/lib/activity-logger'
import { isOrderStatus } from '@/lib/orderStatus'
import { computeOrderItems, computeOrderTotals, normalizeCurrencyCode } from '@/lib/order-totals'
import { customWindow } from '@/lib/report-periods'
import { assertStoreInScope, isStoreScopeError, getScope, scopeWhereForOrders } from '@/lib/scope'

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAdminHybrid(request, ['SUPER_ADMIN', 'STORE_ADMIN'])
    if (authResult instanceof NextResponse) {
      return authResult
    }
    const scope = getScope(authResult)

    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status')
    const paymentStatus = searchParams.get('paymentStatus')
    const storeId = searchParams.get('storeId')
    const userId = searchParams.get('userId')
    const lookup = searchParams.get('lookup')
    const page = Math.max(1, parseInt(searchParams.get('page') || '1') || 1)
    const limit = Math.min(500, Math.max(1, parseInt(searchParams.get('limit') || '20') || 20))
    // Custom date window on the order date: from/to are inclusive IST calendar days (YYYY-MM-DD).
    const from = searchParams.get('from')
    const to = searchParams.get('to')

    if (lookup === 'customers') {
      const customerWhere: Prisma.UserWhereInput = {
        role: 'CUSTOMER',
        isActive: true,
      }

      if (scope.role === 'STORE_ADMIN') {
        customerWhere.orders = {
          some: scopeWhereForOrders(scope),
        }
      }

      const customers = await prisma.user.findMany({
        where: customerWhere,
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          addresses: {
            select: {
              id: true,
              title: true,
              street: true,
              city: true,
              state: true,
              zipCode: true,
              isDefault: true
            },
            orderBy: [
              { isDefault: 'desc' },
              { createdAt: 'desc' }
            ]
          }
        },
        orderBy: {
          createdAt: 'desc'
        }
      })

      return NextResponse.json({
        success: true,
        customers
      })
    }

    const whereClause: Prisma.OrderWhereInput = {
      AND: [scopeWhereForOrders(scope)],
    }
    const andFilters = whereClause.AND as Prisma.OrderWhereInput[]

    if (status && status !== 'all') {
      const statuses = status
        .split(',')
        .map((value) => value.trim())
        .filter((value) => isOrderStatus(value))

      if (statuses.length === 1) {
        andFilters.push({ status: statuses[0] as OrderStatus })
      } else if (statuses.length > 1) {
        andFilters.push({ status: { in: statuses as OrderStatus[] } })
      }
    }
    
    if (paymentStatus && paymentStatus !== 'all') {
      andFilters.push({ paymentStatus: paymentStatus as PaymentStatus })
    }
    
    if (storeId) {
      try {
        await assertStoreInScope(storeId, scope)
      } catch (scopeError) {
        if (isStoreScopeError(scopeError)) {
          return NextResponse.json({ error: scopeError.message }, { status: 403 })
        }
        throw scopeError
      }
      andFilters.push({ storeId })
    }
    
    if (userId) {
      andFilters.push({ userId })
    }

    if (from || to) {
      const range = customWindow(from || to, to || from)
      if (!range.ok) return NextResponse.json({ error: range.error }, { status: 400 })
      // Only one bound given → open-ended on the other side.
      const gte = from ? range.window.start : undefined
      const lt = to ? range.window.end : undefined
      if (from && to) {
        const closed = customWindow(from, to)
        if (!closed.ok) return NextResponse.json({ error: closed.error }, { status: 400 })
        andFilters.push({ createdAt: { gte: closed.window.start, lt: closed.window.end } })
      } else {
        andFilters.push({ createdAt: { ...(gte ? { gte } : {}), ...(lt ? { lt } : {}) } })
      }
    }

    const skip = (page - 1) * limit

    try {
      const [orders, totalCount] = await Promise.all([
        prisma.order.findMany({
          where: whereClause,
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true
              }
            },
            store: true,
            address: true,
            items: {
              include: {
                service: true
              }
            },
            pickupRider: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true
              }
            },
            deliveryRider: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true
              }
            }
          },
          orderBy: { createdAt: 'desc' },
          skip,
          take: limit
        }),
        prisma.order.count({ where: whereClause })
      ])

      // Latest rider update per order in ONE query. (One findFirst per order, run in parallel, opened
      // ~limit+2 simultaneous queries and exhausted the pooled connection limit on cold starts → 500.)
      const orderIds = orders.map((order) => order.id)
      const latestIds = orderIds.length
        ? await prisma.$queryRaw<Array<{ id: string }>>`
            SELECT DISTINCT ON (metadata->>'orderId') id
            FROM activities
            WHERE type = 'RIDER_STATUS_UPDATE'::"ActivityType"
              AND metadata->>'orderId' = ANY(${orderIds}::text[])
            ORDER BY metadata->>'orderId', "createdAt" DESC`
        : []
      const latestActivities = latestIds.length
        ? await prisma.activity.findMany({
            where: { id: { in: latestIds.map((row) => row.id) } },
            select: {
              id: true,
              description: true,
              metadata: true,
              createdAt: true,
              user: { select: { id: true, firstName: true, lastName: true } }
            }
          })
        : []
      const latestRiderUpdateByOrderId = new Map(
        latestActivities.map((activity) => [
          String((activity.metadata as { orderId?: unknown } | null)?.orderId ?? ''),
          activity
        ])
      )

      const ordersWithRiderUpdates = orders.map((order) => ({
        ...order,
        latestRiderUpdate: latestRiderUpdateByOrderId.get(order.id) ?? null
      }))
      
      return NextResponse.json({
        success: true,
        orders: ordersWithRiderUpdates,
        pagination: {
          total: totalCount,
          page,
          limit,
          totalPages: Math.ceil(totalCount / limit)
        }
      })
    } catch (dbError) {
      console.error('Database error fetching orders:', dbError)
      return NextResponse.json(
        { error: 'Failed to fetch orders from database' },
        { status: 500 }
      )
    }
  } catch (err) {
    console.error('orders GET error', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : 'failed' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await requireAdminHybrid(request, ['SUPER_ADMIN', 'STORE_ADMIN'])
    if (authResult instanceof NextResponse) {
      return authResult
    }
    const scope = getScope(authResult)

    const body = await request.json()
    const { 
      userId, 
      storeId, 
      addressId, 
      items, // Array of {serviceId, quantity, price, notes?}
      pickupDate,
      deliveryDate,
      specialInstructions,
      currency
    } = body

    if (!storeId || !userId || !addressId || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ 
        error: 'Store ID, customer, address, and at least one item are required' 
      }, { status: 400 })
    }

    try {
      // Validate store exists
      const store = await prisma.store.findUnique({ where: { id: storeId } })
      if (!store) {
        return NextResponse.json({ error: 'Store not found' }, { status: 404 })
      }
      try {
        await assertStoreInScope(storeId, scope)
      } catch (scopeError) {
        if (isStoreScopeError(scopeError)) {
          return NextResponse.json({ error: scopeError.message }, { status: 403 })
        }
        throw scopeError
      }

      // Validate selected customer exists
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          role: true
        }
      })
      if (!user) {
        return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
      }
      if (user.role !== 'CUSTOMER') {
        return NextResponse.json({ error: 'Selected user is not a customer' }, { status: 400 })
      }

      // Validate selected address exists and belongs to selected customer
      const address = await prisma.address.findFirst({
        where: {
          id: addressId,
          userId
        },
        select: { id: true }
      })
      if (!address) {
        return NextResponse.json({ error: 'Address not found for selected customer' }, { status: 404 })
      }

      const preparedItems: Array<{
        serviceId: string
        quantity: number
        unitPrice: number
        notes: string
      }> = []

      for (const item of items) {
        if (!item.serviceId || typeof item.serviceId !== 'string') {
          return NextResponse.json({
            error: 'Each order item must include a valid service'
          }, { status: 400 })
        }

        const quantity = Number(item.quantity)
        if (!Number.isFinite(quantity) || quantity <= 0) {
          return NextResponse.json({
            error: `Invalid quantity for service: ${item.serviceId}`
          }, { status: 400 })
        }

        const unitPrice = Number(item.unitPrice ?? item.price)
        if (!Number.isFinite(unitPrice) || unitPrice < 0) {
          return NextResponse.json({ 
            error: `Invalid price for item: ${item.serviceId || item.itemType}` 
          }, { status: 400 })
        }

        preparedItems.push({
          serviceId: item.serviceId,
          quantity,
          unitPrice,
          notes: item.notes || item.instructions || ''
        })
      }

      const currencyCode = normalizeCurrencyCode(currency)
      const computedItems = computeOrderItems(
        preparedItems.map((item) => ({
          quantity: item.quantity,
          unitPrice: item.unitPrice
        }))
      )
      const totals = computeOrderTotals(computedItems, { currency: currencyCode })

      // Generate unique order number
      const orderNumber = `WL-${Date.now()}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`

      const order = await prisma.order.create({
        data: {
          orderNumber,
          userId,
          storeId,
          addressId,
          currency: totals.currency,
          subtotal: totals.subtotal,
          discount: totals.discount,
          tax: totals.tax,
          total: totals.total,
          totalAmount: totals.totalAmount,
          pickupDate: pickupDate ? new Date(pickupDate) : null,
          deliveryDate: deliveryDate ? new Date(deliveryDate) : null,
          specialInstructions: specialInstructions || '',
          items: {
            create: preparedItems.map((item, index) => ({
              serviceId: item.serviceId,
              quantity: computedItems[index].quantity,
              unitPrice: computedItems[index].unitPrice,
              lineTotal: computedItems[index].lineTotal,
              price: computedItems[index].unitPrice,
              notes: item.notes
            }))
          }
        },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true
            }
          },
          store: true,
          address: true,
          items: {
            include: {
              service: true
            }
          }
        }
      })

      // Log the order creation activity
      await logActivity({
        type: 'ORDER_PLACED',
        description: `Order ${order.orderNumber} placed for ₹${order.totalAmount}`,
        userId: order.userId,
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          totalAmount: order.totalAmount,
          storeId: order.storeId,
          storeName: order.store.name,
          customerName: order.user ? `${order.user.firstName} ${order.user.lastName}` : 'Walk-in Customer'
        }
      })

      return NextResponse.json({
        success: true,
        order,
        message: 'Order created successfully'
      })
    } catch (dbError) {
      console.error('Database error creating order:', dbError)
      return NextResponse.json(
        { error: 'Failed to create order in database' },
        { status: 500 }
      )
    }
  } catch (err) {
    console.error('orders POST error', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : 'failed' }, { status: 500 })
  }
}
