import { NextRequest, NextResponse } from 'next/server'
import { requireAdminHybrid } from '@/lib/hybrid-auth'
import { prisma } from '@/lib/prisma'
import { OrderStatus, PaymentStatus } from '@prisma/client'
import { logActivity } from '@/lib/activity-logger'
import { processOrderCompletionRewards } from '@/lib/loyalty'
import { canTransition, isOrderStatus, type OrderStatusValue } from '@/lib/orderStatus'
import { recomputeOrderTotals } from '@/lib/order-totals'
import { getScope, scopeWhereForOrders } from '@/lib/scope'
import { releaseCouponForOrderInTx } from '@/lib/coupons'
import { invoicePath } from '@/lib/invoice-link'
import { refundCancelledOrder } from '@/lib/payments/service'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authResult = await requireAdminHybrid(request, ['SUPER_ADMIN', 'STORE_ADMIN'])
    if (authResult instanceof NextResponse) {
      return authResult
    }
    const scope = getScope(authResult)

    const { id } = await params

    try {
      const order = await prisma.order.findFirst({
        where: {
          AND: [{ id }, scopeWhereForOrders(scope)]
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
          },
          couponRedemption: {
            select: { codeSnapshot: true, status: true, discountAmount: true }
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
        }
      })

      if (!order) {
        return NextResponse.json({ error: 'Order not found' }, { status: 404 })
      }

      const latestRiderUpdate = await prisma.activity.findFirst({
        where: {
          type: 'RIDER_STATUS_UPDATE',
          metadata: {
            path: ['orderId'],
            equals: order.id
          }
        },
        orderBy: {
          createdAt: 'desc'
        },
        select: {
          id: true,
          description: true,
          metadata: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true
            }
          }
        }
      })

      return NextResponse.json({
        success: true,
        order: {
          ...order,
          latestRiderUpdate,
          // Signed, shareable invoice page (relative; the browser resolves it against its own origin).
          invoiceUrl: invoicePath(order.id),
        },
        message: 'Order retrieved successfully'
      })
    } catch (dbError) {
      console.error('Database error fetching order:', dbError)
      return NextResponse.json(
        { error: 'Failed to fetch order from database' },
        { status: 500 }
      )
    }
  } catch (err) {
    console.error('order GET error', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : 'failed' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authResult = await requireAdminHybrid(request, ['SUPER_ADMIN', 'STORE_ADMIN'])
    if (authResult instanceof NextResponse) {
      return authResult
    }
    const scope = getScope(authResult)

    const { id } = await params
    const body = await request.json()
    const {
      status,
      paymentStatus,
      pickupDate,
      deliveryDate,
      specialInstructions,
      stripePaymentIntentId,
      pickupRiderId,
      deliveryRiderId,
      force
    } = body

    try {
      // Check if order exists
      const existingOrder = await prisma.order.findFirst({
        where: {
          AND: [{ id }, scopeWhereForOrders(scope)]
        }
      })

      if (!existingOrder) {
        return NextResponse.json({ error: 'Order not found' }, { status: 404 })
      }

      if (status !== undefined) {
        if (typeof status !== 'string' || !isOrderStatus(status)) {
          return NextResponse.json({ error: 'Invalid order status' }, { status: 400 })
        }

        const fromStatus = existingOrder.status as OrderStatusValue
        const toStatus = status as OrderStatusValue
        const canForceOverride = authResult.role === 'SUPER_ADMIN' && force === true

        if (!canTransition(fromStatus, toStatus) && !canForceOverride) {
          return NextResponse.json(
            { error: `Invalid status transition from ${fromStatus} to ${toStatus}` },
            { status: 400 }
          )
        }
      }

      const updateData: {
        status?: OrderStatus;
        paymentStatus?: PaymentStatus;
        pickupDate?: Date | null;
        deliveryDate?: Date | null;
        specialInstructions?: string;
        stripePaymentIntentId?: string;
        pickupRiderId?: string | null;
        deliveryRiderId?: string | null;
      } = {}

      // Update order info
      if (status !== undefined) updateData.status = status as OrderStatus
      if (paymentStatus !== undefined) updateData.paymentStatus = paymentStatus
      if (pickupDate !== undefined) {
        updateData.pickupDate = pickupDate ? new Date(pickupDate) : null
      }
      if (deliveryDate !== undefined) {
        updateData.deliveryDate = deliveryDate ? new Date(deliveryDate) : null
      }
      if (specialInstructions !== undefined) updateData.specialInstructions = specialInstructions
      if (stripePaymentIntentId !== undefined) updateData.stripePaymentIntentId = stripePaymentIntentId

      // Update rider assignments
      if (pickupRiderId !== undefined) {
        updateData.pickupRiderId = pickupRiderId || null
      }
      if (deliveryRiderId !== undefined) {
        updateData.deliveryRiderId = deliveryRiderId || null
      }

      // Status change + coupon release are atomic; release is idempotent (only an ACTIVE use is released).
      const updatedOrder = await prisma.$transaction(async (tx) => {
        const result = await tx.order.update({
          where: { id },
          data: updateData,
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
          }
        })
        if (result.status === 'CANCELLED') {
          await releaseCouponForOrderInTx(tx, result.id)
        }
        return result
      }, { maxWait: 15000, timeout: 30000 })
      // The order is saved at this point; the follow-up steps below must never turn a saved update into an error.
      // Paid orders: request a FULL refund (stays pending until the gateway confirms it).
      if (updatedOrder.status === 'CANCELLED') {
        await refundCancelledOrder(updatedOrder.id).catch((err) => console.error('refund after cancellation failed', err))
      }

      // Keep normalized monetary fields synced on every update path.
      await recomputeOrderTotals(updatedOrder.id).catch((err) => console.error('recomputeOrderTotals failed', err))

      // Log activity if payment status changed to PAID
      if (paymentStatus === 'PAID' && existingOrder.paymentStatus !== 'PAID') {
        await logActivity({
          type: 'PAYMENT_RECEIVED',
          description: `Payment of ₹${updatedOrder.totalAmount} received for order ${updatedOrder.orderNumber}`,
          userId: updatedOrder.userId,
          metadata: {
            orderId: updatedOrder.id,
            orderNumber: updatedOrder.orderNumber,
            amount: updatedOrder.totalAmount,
            storeId: updatedOrder.storeId,
            storeName: updatedOrder.store.name,
            customerName: updatedOrder.user ? `${updatedOrder.user.firstName} ${updatedOrder.user.lastName}` : 'Walk-in Customer'
          }
        })
      }

      // Log activity if order status changed to COMPLETED
      if (status === 'COMPLETED' && existingOrder.status !== 'COMPLETED') {

        // Process Loyalty & Referral Rewards
        await processOrderCompletionRewards(updatedOrder.id).catch((err) => console.error('completion rewards failed', err))

        await logActivity({
          type: 'ORDER_COMPLETED',
          description: `Order ${updatedOrder.orderNumber} completed and delivered`,
          userId: updatedOrder.userId,
          metadata: {
            orderId: updatedOrder.id,
            orderNumber: updatedOrder.orderNumber,
            totalAmount: updatedOrder.totalAmount,
            storeId: updatedOrder.storeId,
            storeName: updatedOrder.store.name,
          }
        })
      }

      return NextResponse.json({
        success: true,
        order: updatedOrder,
        message: 'Order updated successfully'
      })
    } catch (dbError) {
      console.error('Database error updating order:', dbError)
      const code = (dbError as { code?: string } | null)?.code
      const error =
        code === 'P2003' ? 'The selected rider or store no longer exists. Refresh the page and try again.'
        : code === 'P2025' ? 'This order no longer exists. Refresh the page.'
        : code === 'P2028' || code === 'P1001' || code === 'P1008' ? 'The database is busy. Please try again in a moment.'
        : 'Failed to update order. Please try again.'
      return NextResponse.json({ error }, { status: 500 })
    }
  } catch (err) {
    console.error('order PUT error', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : 'failed' }, { status: 500 })
  }
}

// Also support PATCH for partial updates
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return PUT(request, { params })
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authResult = await requireAdminHybrid(request, ['SUPER_ADMIN', 'STORE_ADMIN'])
    if (authResult instanceof NextResponse) {
      return authResult
    }
    const scope = getScope(authResult)

    const { id } = await params

    try {
      // Check if order exists
      const existingOrder = await prisma.order.findFirst({
        where: {
          AND: [{ id }, scopeWhereForOrders(scope)]
        },
        include: {
          items: true
        }
      })

      if (!existingOrder) {
        return NextResponse.json({ error: 'Order not found' }, { status: 404 })
      }

      // Check if order can be deleted (only allow deletion of PENDING or CANCELLED orders)
      if (!['PENDING', 'CANCELLED'].includes(existingOrder.status)) {
        return NextResponse.json({
          error: 'Can only delete pending or cancelled orders. Update status to CANCELLED first if needed.'
        }, { status: 400 })
      }

      // Payment history must be kept for accounting/refunds.
      const paymentCount = await prisma.payment.count({ where: { orderId: id } })
      if (paymentCount > 0) {
        return NextResponse.json({
          error: 'Cannot delete an order that has payment records. Cancel it instead.'
        }, { status: 400 })
      }

      // Delete order items first
      await prisma.orderItem.deleteMany({
        where: { orderId: id }
      })

      // Delete the order
      await prisma.order.delete({
        where: { id }
      })

      return NextResponse.json({
        success: true,
        message: 'Order deleted successfully'
      })
    } catch (dbError) {
      console.error('Database error deleting order:', dbError)
      return NextResponse.json(
        { error: 'Failed to delete order from database' },
        { status: 500 }
      )
    }
  } catch (err) {
    console.error('order DELETE error', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : 'failed' }, { status: 500 })
  }
}
