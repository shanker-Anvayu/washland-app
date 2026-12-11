"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useToast } from '@/components/ToastProvider'
import StoreAdminLayout from '@/components/StoreAdminLayout'
import OrderShareActions from '@/components/orders/OrderShareActions'
import NewCustomerModal, { type CreatedCustomer, type CustomerAddress } from '@/components/orders/NewCustomerModal'
import { formatINR, formatMeasure, lineQuantityText, normalizeIndianMobile, type WalkInBill } from '@/lib/walk-in'
import { formatTagDate, normalizeTagWidth, printGarmentTags, type GarmentTag } from '@/lib/garment-tags'
import {
  DRY_CLEANING_SEGMENTS,
  POS_CATEGORIES,
  POS_TIME_SLOTS,
  posCategoryLabel,
  segmentLabel,
  segmentOf,
  type PosCategoryKey,
  type PosSegment,
  type Uom,
} from '@/lib/pos-catalog'
import PhoneOtp, { type OtpVerified } from '@/components/otp/PhoneOtp'

interface Service {
  id: string
  name: string
  category: string
  posCategory: PosCategoryKey
  /** Mens / Womens / Kids (Dry Cleaning sub-tabs), from the catalog category. */
  segment: PosSegment | null
  uom: Uom
  price: number
}

/** "Shirt · Kids" style label so same-named items in different segments are distinguishable. */
const serviceLabel = (s: Pick<Service, 'name' | 'segment'>) => (s.segment ? `${s.name} · ${segmentLabel(s.segment)}` : s.name)

/** Inputs are kept as strings so staff can type "2." or clear a field while editing. */
interface Line {
  key: string
  serviceId: string
  measure: string
  noOfClothes: string
  remark: string
}

interface PosCustomer {
  id?: string
  name: string
  phone: string // 10-digit local number
  verified: boolean
  advance: number
  outstanding: number
  email?: string | null
  /** Saved delivery addresses (the store counter is always available as well). */
  addresses?: CustomerAddress[]
}

/** Select value for "book at the store counter" (no customer address). */
const COUNTER = ''

interface CreatedResult {
  duplicate: boolean
  order: { id: string; orderNumber: string; status: string; paymentStatus: string; paymentMethod?: string | null }
  bill: WalkInBill
  whatsapp: { mode: string; phone: string; message: string; url: string; delivery: { status: string; mode: string; detail?: string } | null }
  tags: GarmentTag[]
}

type PayMode = 'LATER' | 'CASH' | 'UPI' | 'CARD'

function newIdempotencyKey() {
  try {
    return `walkin-${crypto.randomUUID()}`
  } catch {
    return `walkin-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  }
}

let lineSeq = 0
const nextLineKey = () => `l${++lineSeq}`

/** YYYY-MM-DD for "today + days" on the IST calendar. */
function istDate(daysFromToday = 0) {
  return new Date(Date.now() + 5.5 * 3600_000 + daysFromToday * 86400_000).toISOString().slice(0, 10)
}

const ICONS: Array<[RegExp, string]> = [
  [/saree|sari/i, '🥻'],
  [/lehenga|sherwani|kurta|kurti|dress|gown/i, '👘'],
  [/suit|blazer|coat|jacket/i, '🧥'],
  [/shirt|t-?shirt|top|polo/i, '👕'],
  [/trouser|pant|jeans|short|skirt|adult|kids?|child/i, '👖'],
  [/blanket|quilt|comforter|duvet|bed|pillow|sheet/i, '🛏️'],
  [/curtain/i, '🪟'],
  [/sofa|carpet|mat|towel/i, '🛋️'],
  [/shoe|sneaker/i, '👟'],
  [/bag/i, '👜'],
  [/iron/i, '♨️'],
  [/express|same day/i, '⚡'],
]
const iconFor = (name: string) => ICONS.find(([re]) => re.test(name))?.[1] ?? '🧺'

const card: CSSProperties = {
  backgroundColor: 'white',
  borderRadius: '0.75rem',
  padding: '1.25rem',
  boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)',
  border: '1px solid #e5e7eb',
}
const input: CSSProperties = {
  width: '100%',
  padding: '0.55rem 0.7rem',
  border: '1px solid #d1d5db',
  borderRadius: '0.5rem',
  fontSize: '0.92rem',
  boxSizing: 'border-box',
}
// One shared height so every control in the top bar (inputs, read-only date, LIST / PAYMENT) sits on the same baseline.
const HEADER_H = '2.5rem'
const headerField: CSSProperties = { ...input, height: HEADER_H, padding: '0 0.7rem' }
const headerBtn: CSSProperties = { height: HEADER_H, padding: '0 1rem', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }
const label: CSSProperties = { display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: '0.25rem', textTransform: 'uppercase', letterSpacing: '0.03em' }
const primaryBtn: CSSProperties = {
  backgroundColor: '#1e40af',
  color: 'white',
  border: 'none',
  borderRadius: '0.5rem',
  padding: '0.7rem 1.25rem',
  fontWeight: 600,
  cursor: 'pointer',
  fontSize: '0.95rem',
}
const secondaryBtn: CSSProperties = {
  backgroundColor: 'white',
  color: '#374151',
  border: '1px solid #d1d5db',
  borderRadius: '0.5rem',
  padding: '0.6rem 1rem',
  fontWeight: 500,
  cursor: 'pointer',
  fontSize: '0.9rem',
}
const th: CSSProperties = { padding: '0.5rem 0.4rem', textAlign: 'left', fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.03em', whiteSpace: 'nowrap' }
const td: CSSProperties = { padding: '0.45rem 0.4rem', verticalAlign: 'middle', fontSize: '0.88rem', color: '#111827' }
const cell: CSSProperties = { ...input, padding: '0.35rem 0.45rem', fontSize: '0.88rem' }

export default function CreateOrderPos() {
  const router = useRouter()
  const toast = useToast()
  const { data: session, status: sessionStatus } = useSession()

  const [userRole, setUserRole] = useState('')
  const [userEmail, setUserEmail] = useState('')
  const [userName, setUserName] = useState('')
  const [storeId, setStoreId] = useState('')
  const [storeName, setStoreName] = useState('')
  const [storeLocation, setStoreLocation] = useState<{ city?: string | null; state?: string | null; zipCode?: string | null }>({})

  const [services, setServices] = useState<Service[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  // --- customer ---
  const [customer, setCustomer] = useState<PosCustomer | null>(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PosCustomer[]>([])
  const [searching, setSearching] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [walkInOtp, setWalkInOtp] = useState<OtpVerified | null>(null)
  const [addressId, setAddressId] = useState<string>(COUNTER)

  // --- order header ---
  const [pickupDate, setPickupDate] = useState(() => istDate(0))
  const [deliveryDate, setDeliveryDate] = useState(() => istDate(2))
  const [pickupTime, setPickupTime] = useState('')
  const [deliveryTime, setDeliveryTime] = useState('')
  const [notes, setNotes] = useState('')

  // --- items ---
  const [activeCategory, setActiveCategory] = useState<PosCategoryKey | null>('DRY_CLEANING')
  const [dcSegment, setDcSegment] = useState<PosSegment | 'ALL'>('ALL')
  const [search, setSearch] = useState('')
  const [lines, setLines] = useState<Line[]>([])

  // --- payment / coupon ---
  const [showPayment, setShowPayment] = useState(false)
  const [payMode, setPayMode] = useState<PayMode>('LATER')
  const [couponInput, setCouponInput] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number; total: number } | null>(null)
  const [couponMessage, setCouponMessage] = useState('')
  const [applyingCoupon, setApplyingCoupon] = useState(false)

  // --- LIST (customer's recent orders) ---
  const [showList, setShowList] = useState(false)
  const [recent, setRecent] = useState<Array<{ id: string; orderNumber: string; createdAt: string; status: string; paymentStatus: string; totalAmount: number }> | null>(null)

  // --- submit ---
  const [reviewing, setReviewing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey)
  const [created, setCreated] = useState<CreatedResult | null>(null)
  const [autoPrint, setAutoPrint] = useState(true)

  useEffect(() => {
    try {
      if (localStorage.getItem('walkin:autoPrintTags') === '0') setAutoPrint(false)
    } catch {}
  }, [])

  // Role/email come from the NextAuth session (the /admin layout already requires it).
  useEffect(() => {
    if (sessionStatus !== 'authenticated') return
    const role = String(session?.user?.role ?? '')
    const sid = localStorage.getItem('storeId') || (session?.user as { storeId?: string | null } | undefined)?.storeId || ''

    if (role !== 'STORE_ADMIN') {
      router.push('/admin/login')
      return
    }
    if (!sid) {
      toast.error('Error', 'No store selected. Please login again.')
      router.push('/admin/login')
      return
    }
    setUserRole(role)
    setUserEmail(session?.user?.email || '')
    setStoreId(sid)

    const handleAuthUpdate = (e: CustomEvent) => {
      if (e.detail?.name) setUserName(e.detail.name)
      if (e.detail?.storeName) setStoreName(e.detail.storeName)
    }
    window.addEventListener('auth:session', handleAuthUpdate as EventListener)
    return () => window.removeEventListener('auth:session', handleAuthUpdate as EventListener)
  }, [router, toast, session, sessionStatus])

  useEffect(() => {
    if (!storeId) return
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setLoadError('')
      try {
        const res = await fetch(`/api/admin/store-services?storeId=${encodeURIComponent(storeId)}`)
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data?.error || 'Failed to load services')
        if (cancelled) return
        if (data?.store?.name) setStoreName((s) => s || data.store.name)
        if (data?.store) setStoreLocation({ city: data.store.city, state: data.store.state, zipCode: data.store.zipCode })
        setServices(
          (data.services || [])
            .filter((s: any) => Boolean(s.isAvailable))
            .map((s: any) => ({
              id: s.id,
              name: s.name,
              category: s.category || 'General',
              posCategory: s.posCategory,
              segment: s.posCategory === 'DRY_CLEANING' ? segmentOf({ category: s.category }) : null,
              uom: s.uom === 'KG' ? 'KG' : 'NOS',
              price: Number(s.effectivePrice ?? 0),
            }))
        )
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'Failed to load services')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [storeId])

  const serviceById = useMemo(() => new Map(services.map((s) => [s.id, s])), [services])

  // ---------------------------------------------------------------- customer picker
  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) {
      setResults([])
      return
    }
    let cancelled = false
    const t = setTimeout(async () => {
      setSearching(true)
      try {
        const res = await fetch(`/api/admin/customers/lookup?q=${encodeURIComponent(q)}`)
        const data = await res.json().catch(() => ({}))
        if (!cancelled && res.ok) setResults(data.customers ?? [])
      } finally {
        if (!cancelled) setSearching(false)
      }
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [query])

  const normalizedPhone = customer ? normalizeIndianMobile(customer.phone) : null
  const customerVerified = Boolean(customer && normalizedPhone && (customer.verified || (walkInOtp && walkInOtp.phone === `+91${normalizedPhone}`)))

  function selectCustomer(c: PosCustomer, preferredAddressId: string = COUNTER) {
    setCustomer(c)
    setWalkInOtp(null)
    setQuery('')
    setResults([])
    setShowCreate(false)
    setRecent(null)
    setAppliedCoupon(null)
    setAddressId(preferredAddressId && (c.addresses ?? []).some((a) => a.id === preferredAddressId) ? preferredAddressId : COUNTER)
  }

  function clearCustomer() {
    setCustomer(null)
    setWalkInOtp(null)
    setRecent(null)
    setShowList(false)
    setAppliedCoupon(null)
    setAddressId(COUNTER)
  }

  /** "+" dialog saved a (new or existing verified) customer: select them and the address just entered. */
  const handleCustomerCreated = useCallback((c: CreatedCustomer, newAddressId: string) => {
    selectCustomer({ ...c, verified: true }, newAddressId)
    toast.success('Customer saved', `${c.name} is selected for this order.`)
  }, [toast])
  const closeCreate = useCallback(() => setShowCreate(false), [])

  // ---------------------------------------------------------------- items
  const categoryServices = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (q) return services.filter((s) => s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q) || posCategoryLabel(s.posCategory).toLowerCase().includes(q))
    if (!activeCategory) return []
    return services.filter(
      (s) => s.posCategory === activeCategory && (activeCategory !== 'DRY_CLEANING' || dcSegment === 'ALL' || s.segment === dcSegment)
    )
  }, [services, search, activeCategory, dcSegment])

  const segmentCounts = useMemo(() => {
    const m = new Map<PosSegment | 'ALL', number>()
    for (const s of services) {
      if (s.posCategory !== 'DRY_CLEANING') continue
      m.set('ALL', (m.get('ALL') ?? 0) + 1)
      if (s.segment) m.set(s.segment, (m.get(s.segment) ?? 0) + 1)
    }
    return m
  }, [services])

  const categoryCounts = useMemo(() => {
    const m = new Map<PosCategoryKey, number>()
    for (const s of services) m.set(s.posCategory, (m.get(s.posCategory) ?? 0) + 1)
    return m
  }, [services])

  function addService(id: string) {
    setLines((prev) => {
      const existing = prev.find((l) => l.serviceId === id && !l.remark && !l.noOfClothes)
      if (existing) {
        return prev.map((l) => (l.key === existing.key ? { ...l, measure: formatMeasure((Number(l.measure) || 0) + 1) } : l))
      }
      return [...prev, { key: nextLineKey(), serviceId: id, measure: '1', noOfClothes: '', remark: '' }]
    })
    setReviewing(false)
  }
  function patchLine(key: string, patch: Partial<Line>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  }
  function removeLine(key: string) {
    setLines((prev) => prev.filter((l) => l.key !== key))
    setReviewing(false)
  }

  const computed = lines.map((l) => {
    const s = serviceById.get(l.serviceId)
    const measure = Number(l.measure)
    const clothes = l.noOfClothes.trim() === '' ? null : Number(l.noOfClothes)
    let error = ''
    if (!s) error = 'Service unavailable'
    else if (!Number.isFinite(measure) || measure <= 0) error = 'Enter No / Kg'
    else if (s.uom === 'NOS' && !Number.isInteger(measure)) error = 'Whole number only'
    else if (clothes !== null && (!Number.isInteger(clothes) || clothes < 0)) error = 'Clothes must be a whole number'
    const total = s && !error ? Math.round(s.price * measure * 100) / 100 : 0
    return { line: l, service: s, measure, clothes, total, error }
  })
  const previewTotal = computed.reduce((sum, c) => sum + c.total, 0)
  const allValid = computed.length > 0 && computed.every((c) => !c.error)
  const totalClothes = computed.reduce((sum, c) => sum + (c.clothes ?? 0), 0)
  const billTotal = appliedCoupon ? appliedCoupon.total : previewTotal
  const canReview = allValid && customerVerified && Boolean(customer)
  const editLocked = reviewing || submitting

  const itemsPayload = lines.map((l) => ({
    serviceId: l.serviceId,
    measure: Number(l.measure),
    noOfClothes: l.noOfClothes.trim() === '' ? null : Number(l.noOfClothes),
    remark: l.remark.trim() || null,
  }))

  // Items or customer changed: a previewed coupon discount may no longer be valid.
  const couponBasis = JSON.stringify([itemsPayload, normalizedPhone])
  useEffect(() => {
    setAppliedCoupon(null)
  }, [couponBasis])

  async function applyCoupon() {
    const code = couponInput.trim()
    if (!code || !allValid) return
    setApplyingCoupon(true)
    setCouponMessage('')
    try {
      const res = await fetch('/api/admin/orders/walk-in/coupon-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId, code, phone: customer?.phone ?? '', items: itemsPayload }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.valid) {
        setAppliedCoupon(null)
        setCouponMessage(data?.error || 'Coupon could not be applied')
        return
      }
      setAppliedCoupon({ code: data.coupon.code, discount: data.discount, total: data.total })
      setCouponInput(data.coupon.code)
    } catch {
      setCouponMessage('Coupon could not be applied')
    } finally {
      setApplyingCoupon(false)
    }
  }

  // ---------------------------------------------------------------- LIST
  async function toggleList() {
    const next = !showList
    setShowList(next)
    if (next && customer?.id && recent === null) {
      try {
        const res = await fetch(`/api/admin/orders?storeId=${encodeURIComponent(storeId)}&userId=${encodeURIComponent(customer.id)}&limit=10`)
        const data = await res.json().catch(() => ({}))
        setRecent(res.ok ? (data.orders ?? []).map((o: any) => ({ id: o.id, orderNumber: o.orderNumber, createdAt: o.createdAt, status: o.status, paymentStatus: o.paymentStatus, totalAmount: Number(o.totalAmount) })) : [])
      } catch {
        setRecent([])
      }
    }
  }

  // ---------------------------------------------------------------- submit
  async function confirmOrder() {
    if (!canReview || submitting || !customer) return
    setSubmitting(true)
    setSubmitError('')
    try {
      const res = await fetch('/api/admin/orders/walk-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId,
          customerName: customer.name.trim(),
          phone: customer.phone,
          notes,
          idempotencyKey,
          ...(walkInOtp && !customer.verified ? { otpToken: walkInOtp.token } : {}),
          items: itemsPayload,
          pickupDate: pickupDate || undefined,
          deliveryDate: deliveryDate || undefined,
          pickupTime: pickupTime || undefined,
          deliveryTime: deliveryTime || undefined,
          ...(addressId ? { addressId } : {}),
          ...(payMode !== 'LATER' ? { paymentMethod: payMode, markPaid: true } : {}),
          // Only the code is sent; the discount is calculated on the server.
          ...(appliedCoupon ? { couponCode: appliedCoupon.code } : {}),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok && data?.couponError) {
        // Coupon no longer valid (e.g. limit reached meanwhile). Nothing was created.
        setAppliedCoupon(null)
        setCouponMessage(data.error)
        setReviewing(false)
        throw new Error(`${data.error} Remove or change the coupon and confirm again`)
      }
      if (!res.ok && (data?.code === 'VERIFICATION_REQUIRED' || data?.code === 'AMBIGUOUS_PHONE')) {
        setWalkInOtp(null)
        setCustomer((c) => (c ? { ...c, verified: false } : c))
        setReviewing(false)
      }
      if (!res.ok || !data?.success) {
        const detail = data?.code && !['VERIFICATION_REQUIRED', 'AMBIGUOUS_PHONE'].includes(data.code) ? ` (ref ${data.code})` : ''
        throw new Error(`${data?.error || `Request failed (${res.status})`}${detail}`)
      }
      setCreated(data as CreatedResult)
      toast.success('Order created', `Order ${data.order.orderNumber} saved.`)
    } catch (err) {
      // Keep the same idempotency key so a retry can never create a second order.
      setSubmitError(err instanceof Error ? err.message : 'Failed to create order')
    } finally {
      setSubmitting(false)
    }
  }

  // Print the garment tags right after a brand-new order is confirmed.
  const printedFor = useRef<string | null>(null)
  useEffect(() => {
    if (!created || created.duplicate || !autoPrint || created.tags.length === 0) return
    if (printedFor.current === created.order.id) return
    printedFor.current = created.order.id
    let width = 58
    try {
      width = normalizeTagWidth(localStorage.getItem('pos:tagWidthMm'))
    } catch {}
    const t = setTimeout(() => printGarmentTags(created.tags, width), 400)
    return () => clearTimeout(t)
  }, [created, autoPrint])

  function startNew() {
    setLines([])
    setCustomer(null)
    setQuery('')
    setResults([])
    setNotes('')
    setWalkInOtp(null)
    setReviewing(false)
    setSubmitError('')
    setCreated(null)
    setCouponInput('')
    setAppliedCoupon(null)
    setCouponMessage('')
    setPayMode('LATER')
    setShowPayment(false)
    setShowList(false)
    setRecent(null)
    setActiveCategory('DRY_CLEANING')
    setDcSegment('ALL')
    setAddressId(COUNTER)
    setSearch('')
    setPickupDate(istDate(0))
    setDeliveryDate(istDate(2))
    setPickupTime('')
    setDeliveryTime('')
    setIdempotencyKey(newIdempotencyKey())
  }

  function handleSignOut() {
    localStorage.removeItem('userRole')
    localStorage.removeItem('storeId')
    localStorage.removeItem('userEmail')
    localStorage.removeItem('userId')
    window.dispatchEvent(new CustomEvent('auth:session', { detail: null }))
    toast.success('Signed Out', 'You have been successfully signed out.')
    router.push('/')
  }

  const showCatalog = Boolean(customer) // categories appear right after a customer is chosen / created

  return (
    <StoreAdminLayout userRole={userRole} userName={userName || 'Store Admin'} userEmail={userEmail} storeName={storeName} onSignOut={handleSignOut}>
      <div style={{ maxWidth: '88rem', margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1rem' }}>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 700, color: '#111827', margin: 0 }}>Create New Order</h1>
            <p style={{ color: '#6b7280', margin: '0.2rem 0 0' }}>Walk-in counter or doorstep pickup{storeName ? ` · ${storeName}` : ''}</p>
          </div>
          <button type="button" style={secondaryBtn} onClick={() => router.push('/admin/orders')}>
            ← Back to Orders
          </button>
        </div>

        {created ? (
          /* ---------------------------------------------------------- Success: bill, WhatsApp, tags */
          <div style={{ display: 'grid', gap: '1.5rem', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
            <div style={card}>
              <div style={{ padding: '0.75rem 1rem', borderRadius: '0.5rem', backgroundColor: '#ecfdf5', color: '#065f46', marginBottom: '1rem' }}>
                ✓ {created.duplicate ? 'This order was already created — showing the saved order.' : 'Order created successfully.'}
              </div>
              <p style={{ margin: '0 0 0.25rem', color: '#6b7280', fontSize: '0.875rem' }}>Order ID</p>
              <p data-testid="created-order-number" style={{ margin: '0 0 1rem', fontSize: '1.375rem', fontWeight: 700, color: '#111827', wordBreak: 'break-all' }}>
                {created.order.orderNumber}
              </p>
              <BillTable bill={created.bill} />

              <div style={{ marginTop: '1.5rem', borderTop: '1px solid #e5e7eb', paddingTop: '1.25rem' }}>
                <h3 style={{ margin: '0 0 0.5rem', fontSize: '1rem', color: '#111827' }}>Bill &amp; garment tags</h3>
                <OrderShareActions bill={created.bill} tags={created.tags} delivery={created.duplicate ? null : created.whatsapp.delivery} />
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.9rem', fontSize: '0.85rem', color: '#475569' }}>
                  <input
                    type="checkbox"
                    checked={autoPrint}
                    onChange={(e) => {
                      setAutoPrint(e.target.checked)
                      try {
                        localStorage.setItem('walkin:autoPrintTags', e.target.checked ? '1' : '0')
                      } catch {}
                    }}
                  />
                  Print garment tags automatically after confirming an order
                </label>
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '1.5rem' }}>
                <button type="button" style={primaryBtn} onClick={startNew}>
                  New Order
                </button>
                <button type="button" style={secondaryBtn} onClick={() => router.push(`/admin/orders/${created.order.id}`)}>
                  View Order
                </button>
              </div>
            </div>

            <div style={card}>
              <h3 style={{ margin: '0 0 0.75rem', fontSize: '1rem', color: '#111827' }}>WhatsApp message preview</h3>
              <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', backgroundColor: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: '0.5rem', padding: '1rem', fontSize: '0.85rem', margin: 0, fontFamily: 'inherit' }}>
                {created.whatsapp.message}
              </pre>
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '1rem' }}>
            <NewCustomerModal open={showCreate && !customer} storeId={storeId} defaults={storeLocation} onClose={closeCreate} onCreated={handleCustomerCreated} />
            {/* ---------------------------------------------------------- Top bar */}
            <div style={{ ...card, display: 'grid', gap: '1rem' }}>
              <div style={{ display: 'grid', gap: '0.9rem', gridTemplateColumns: 'minmax(260px, 2fr) repeat(auto-fit, minmax(150px, 1fr))', alignItems: 'start' }}>
                {/* Customer selector + quick create */}
                <div style={{ position: 'relative' }}>
                  <label htmlFor="pos-customer" style={label}>Customer</label>
                  {customer ? (
                    <div data-testid="pos-selected-customer" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                      <div style={{ ...headerField, background: '#f8fafc', fontWeight: 600, display: 'flex', alignItems: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {customer.name} · +91 {customer.phone}
                      </div>
                      <button type="button" style={{ ...secondaryBtn, ...headerBtn, padding: '0 0.7rem' }} onClick={clearCustomer} disabled={editLocked} aria-label="Change customer">
                        ✕
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <input
                        id="pos-customer"
                        data-testid="pos-customer-search"
                        placeholder="Search name or mobile…"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        autoComplete="off"
                        style={headerField}
                      />
                      <button type="button" data-testid="pos-add-customer" title="Create new customer" aria-label="Create new customer" aria-haspopup="dialog" style={{ ...primaryBtn, ...headerBtn, padding: '0 0.9rem', fontSize: '1.1rem' }} onClick={() => setShowCreate(true)}>
                        +
                      </button>
                    </div>
                  )}
                  {/* Advance / Outstanding sit directly under the selector */}
                  <div data-testid="pos-balances" style={{ display: 'flex', gap: '1rem', marginTop: '0.35rem', fontSize: '0.82rem' }}>
                    <span style={{ color: '#047857', fontWeight: 600 }}>Advance: {formatINR(customer?.advance ?? 0)}</span>
                    <span style={{ color: (customer?.outstanding ?? 0) > 0 ? '#b91c1c' : '#475569', fontWeight: 600 }}>Outstanding: {formatINR(customer?.outstanding ?? 0)}</span>
                  </div>
                  {!customer && results.length > 0 && (
                    <ul data-testid="pos-customer-results" style={{ position: 'absolute', zIndex: 20, left: 0, right: 0, top: '3.6rem', margin: 0, padding: 0, listStyle: 'none', background: 'white', border: '1px solid #d1d5db', borderRadius: '0.5rem', boxShadow: '0 8px 24px rgba(0,0,0,0.12)', maxHeight: '16rem', overflowY: 'auto' }}>
                      {results.map((c) => (
                        <li key={c.id}>
                          <button type="button" onClick={() => selectCustomer(c)} style={{ width: '100%', textAlign: 'left', padding: '0.55rem 0.75rem', border: 'none', borderBottom: '1px solid #f1f5f9', background: 'white', cursor: 'pointer' }}>
                            <span style={{ fontWeight: 600, color: '#111827' }}>{c.name}</span>
                            <span style={{ color: '#64748b' }}> · +91 {c.phone}</span>
                            {!c.verified && <span style={{ color: '#b45309', fontSize: '0.75rem' }}> · needs OTP</span>}
                            <span style={{ display: 'block', fontSize: '0.75rem', color: '#64748b' }}>
                              Advance {formatINR(c.advance)} · Outstanding {formatINR(c.outstanding)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {!customer && searching && <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Searching…</span>}
                </div>

                <div>
                  <label style={label}>Order Date</label>
                  <div data-testid="pos-order-date" style={{ ...headerField, background: '#f8fafc', display: 'flex', alignItems: 'center', whiteSpace: 'nowrap' }}>{formatTagDate(new Date())}</div>
                </div>
                <div>
                  <label htmlFor="pos-pickup-date" style={label}>Pickup Date</label>
                  <input id="pos-pickup-date" type="date" value={pickupDate} onChange={(e) => setPickupDate(e.target.value)} disabled={editLocked} style={headerField} />
                </div>
                <div>
                  <label htmlFor="pos-delivery-date" style={label}>Delivery Date</label>
                  <input id="pos-delivery-date" type="date" value={deliveryDate} min={pickupDate || undefined} onChange={(e) => setDeliveryDate(e.target.value)} disabled={editLocked} style={headerField} />
                </div>
                <div>
                  <label htmlFor="pos-pickup-time" style={label}>Pickup Time Slot</label>
                  <select id="pos-pickup-time" data-testid="pos-pickup-slot" value={pickupTime} onChange={(e) => setPickupTime(e.target.value)} disabled={editLocked} style={{ ...headerField, background: 'white' }}>
                    <option value="">Any time</option>
                    {POS_TIME_SLOTS.map((slot) => (
                      <option key={slot} value={slot}>{slot}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="pos-delivery-time" style={label}>Delivery Time Slot</label>
                  <select id="pos-delivery-time" data-testid="pos-delivery-slot" value={deliveryTime} onChange={(e) => setDeliveryTime(e.target.value)} disabled={editLocked} style={{ ...headerField, background: 'white' }}>
                    <option value="">Any time</option>
                    {POS_TIME_SLOTS.map((slot) => (
                      <option key={slot} value={slot}>{slot}</option>
                    ))}
                  </select>
                </div>
                <div>
                  {/* invisible label keeps LIST / PAYMENT on the same row as the input boxes */}
                  <span style={{ ...label, visibility: 'hidden' }} aria-hidden="true">Actions</span>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'nowrap' }}>
                  <button type="button" data-testid="pos-list-btn" style={{ ...secondaryBtn, ...headerBtn, ...(showList ? { border: '1px solid #1e40af', color: '#1e40af' } : {}) }} onClick={toggleList} disabled={!customer}>
                    LIST
                  </button>
                  <button type="button" data-testid="pos-payment-btn" style={{ ...secondaryBtn, ...headerBtn, ...(showPayment || payMode !== 'LATER' ? { border: '1px solid #16a34a', color: '#15803d' } : {}) }} onClick={() => setShowPayment((v) => !v)} disabled={!customer}>
                    PAYMENT{payMode !== 'LATER' ? ` · ${payMode}` : ''}
                  </button>
                  </div>
                </div>
              </div>

              {customer && (
                <div data-testid="pos-address" style={{ display: 'grid', gap: '0.25rem', maxWidth: '36rem' }}>
                  <label htmlFor="pos-address-select" style={label}>Pickup / delivery address</label>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <select
                      id="pos-address-select"
                      value={addressId}
                      onChange={(e) => setAddressId(e.target.value)}
                      disabled={editLocked}
                      style={{ ...headerField, background: 'white' }}
                    >
                      <option value={COUNTER}>{`Store counter (walk-in)${storeName ? ` · ${storeName}` : ''}`}</option>
                      {(customer.addresses ?? []).map((a) => (
                        <option key={a.id} value={a.id}>
                          {`${a.title}: ${a.street}, ${a.city} ${a.zipCode}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  {customer.email && <span style={{ fontSize: '0.78rem', color: '#64748b' }}>{customer.email}</span>}
                </div>
              )}

              {customer && !customer.verified && !(walkInOtp && walkInOtp.phone === `+91${normalizedPhone}`) && normalizedPhone && (
                <div data-testid="pos-verify-existing" style={{ maxWidth: '36rem' }}>
                  <p style={{ margin: '0 0 0.5rem', padding: '0.5rem 0.75rem', background: '#fef3c7', borderRadius: '0.5rem', color: '#92400e', fontSize: '0.85rem' }}>
                    This customer&apos;s mobile number has not been verified yet. Verify it once with an OTP to continue.
                  </p>
                  <PhoneOtp phone={customer.phone} purpose="WALK_IN" storeId={storeId} verified={null} onVerified={setWalkInOtp} onAlreadyVerified={() => setCustomer((c) => (c ? { ...c, verified: true } : c))} disabled={false} sendLabel="Verify mobile (send OTP)" />
                </div>
              )}

              {showPayment && customer && (
                <div data-testid="pos-payment-panel" style={{ border: '1px solid #bbf7d0', background: '#f0fdf4', borderRadius: '0.6rem', padding: '1rem', display: 'grid', gap: '0.75rem' }}>
                  <strong style={{ color: '#166534' }}>Payment</strong>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {(['LATER', 'CASH', 'UPI', 'CARD'] as PayMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPayMode(m)}
                        disabled={editLocked}
                        aria-pressed={payMode === m}
                        style={{ ...secondaryBtn, ...(payMode === m ? { background: '#16a34a', color: 'white', border: '1px solid #16a34a' } : {}) }}
                      >
                        {m === 'LATER' ? 'Pay later' : m === 'CASH' ? 'Cash' : m === 'UPI' ? 'UPI' : 'Card'}
                      </button>
                    ))}
                  </div>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#475569' }}>
                    {payMode === 'LATER' ? 'The order is saved as unpaid (outstanding) and can be settled at pickup/delivery.' : `The order will be saved as PAID via ${payMode}.`}
                  </p>
                  <div>
                    <label htmlFor="walkin-coupon" style={label}>Coupon code (optional)</label>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <input id="walkin-coupon" value={couponInput} onChange={(e) => setCouponInput(e.target.value.toUpperCase())} disabled={editLocked || Boolean(appliedCoupon) || applyingCoupon} placeholder="Enter code" autoComplete="off" style={{ ...input, flex: '1 1 160px', width: 'auto', textTransform: 'uppercase' }} />
                      {appliedCoupon ? (
                        <button type="button" style={secondaryBtn} disabled={editLocked} onClick={() => { setAppliedCoupon(null); setCouponMessage('') }}>
                          Remove
                        </button>
                      ) : (
                        <button type="button" style={{ ...secondaryBtn, opacity: !couponInput.trim() || !allValid || applyingCoupon ? 0.5 : 1 }} disabled={editLocked || !couponInput.trim() || !allValid || applyingCoupon} onClick={applyCoupon}>
                          {applyingCoupon ? 'Checking…' : 'Apply'}
                        </button>
                      )}
                    </div>
                    {couponMessage && !appliedCoupon && <p role="alert" style={{ color: '#b91c1c', fontSize: '0.8rem', margin: '0.35rem 0 0' }}>{couponMessage}</p>}
                    {appliedCoupon && <p style={{ color: '#065f46', fontSize: '0.8rem', margin: '0.35rem 0 0' }}>Coupon {appliedCoupon.code} applied: -{formatINR(appliedCoupon.discount)}</p>}
                  </div>
                </div>
              )}

              {showList && customer && (
                <div data-testid="pos-list-panel" style={{ border: '1px solid #e5e7eb', borderRadius: '0.6rem', padding: '0.75rem 1rem', background: '#f8fafc' }}>
                  <strong style={{ color: '#111827' }}>Recent orders — {customer.name}</strong>
                  {!customer.id ? (
                    <p style={{ margin: '0.4rem 0 0', color: '#64748b', fontSize: '0.85rem' }}>New customer — no previous orders.</p>
                  ) : recent === null ? (
                    <p style={{ margin: '0.4rem 0 0', color: '#64748b', fontSize: '0.85rem' }}>Loading…</p>
                  ) : recent.length === 0 ? (
                    <p style={{ margin: '0.4rem 0 0', color: '#64748b', fontSize: '0.85rem' }}>No previous orders at this store.</p>
                  ) : (
                    <ul style={{ margin: '0.4rem 0 0', padding: 0, listStyle: 'none', display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
                      {recent.map((o) => (
                        <li key={o.id}>
                          <a href={`/admin/orders/${o.id}`} style={{ color: '#1e40af' }}>#{o.orderNumber}</a>{' '}
                          <span style={{ color: '#64748b' }}>· {formatTagDate(o.createdAt)} · {o.status} · {o.paymentStatus} · {formatINR(o.totalAmount)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* ---------------------------------------------------------- Categories + search + grid */}
            {!showCatalog ? (
              <div data-testid="pos-select-customer-first" style={{ ...card, color: '#475569', textAlign: 'center' }}>
                Choose or create a customer to start the order.
              </div>
            ) : (
              <div style={card}>
                {!customerVerified && (
                  <p data-testid="walkin-verify-first" style={{ margin: '0 0 0.75rem', padding: '0.5rem 0.75rem', background: '#fef3c7', borderRadius: '0.5rem', color: '#92400e', fontSize: '0.85rem' }}>
                    Verify the customer&apos;s mobile number to be able to create the order. You can still build the item list meanwhile.
                  </p>
                )}
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '1rem' }}>
                  {POS_CATEGORIES.map((c) => {
                    const active = activeCategory === c.key && !search.trim()
                    return (
                      <button
                        key={c.key}
                        type="button"
                        data-testid={`pos-category-${c.key}`}
                        onClick={() => {
                          setActiveCategory(c.key)
                          setSearch('')
                        }}
                        disabled={editLocked}
                        style={{ padding: '0.65rem 1rem', borderRadius: '0.5rem', border: active ? '2px solid #1e40af' : '1px solid #cbd5e1', background: active ? '#1e40af' : 'white', color: active ? 'white' : '#1e293b', fontWeight: 700, fontSize: '0.82rem', letterSpacing: '0.03em', cursor: 'pointer' }}
                      >
                        {c.button}
                        <span style={{ marginLeft: 6, opacity: 0.7, fontWeight: 500 }}>({categoryCounts.get(c.key) ?? 0})</span>
                      </button>
                    )
                  })}
                  <input
                    data-testid="pos-search"
                    type="search"
                    placeholder="Search Items"
                    aria-label="Search Items"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    disabled={editLocked}
                    style={{ ...input, flex: '1 1 200px', width: 'auto', minWidth: 180 }}
                  />
                </div>

                {activeCategory === 'DRY_CLEANING' && !search.trim() && (
                  <div role="tablist" aria-label="Dry cleaning segment" data-testid="pos-dc-segments" style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                    {DRY_CLEANING_SEGMENTS.map((seg) => {
                      const active = dcSegment === seg.key
                      return (
                        <button
                          key={seg.key}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          data-testid={`pos-dc-segment-${seg.key}`}
                          onClick={() => setDcSegment(seg.key)}
                          disabled={editLocked}
                          style={{ padding: '0.4rem 0.9rem', borderRadius: '999px', border: active ? '1px solid #1e40af' : '1px solid #cbd5e1', background: active ? '#dbeafe' : 'white', color: active ? '#1e3a8a' : '#334155', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer' }}
                        >
                          {seg.label}
                          <span style={{ marginLeft: 5, opacity: 0.65, fontWeight: 500 }}>({segmentCounts.get(seg.key) ?? 0})</span>
                        </button>
                      )
                    })}
                  </div>
                )}

                {loading ? (
                  <p style={{ color: '#6b7280' }}>Loading services…</p>
                ) : loadError ? (
                  <p role="alert" style={{ color: '#b91c1c' }}>{loadError}</p>
                ) : !activeCategory && !search.trim() ? (
                  <p style={{ color: '#64748b', margin: 0 }}>Pick a category above to see its items, or search for an item.</p>
                ) : categoryServices.length === 0 ? (
                  <p style={{ color: '#64748b', margin: 0 }}>No available items {search.trim() ? 'match your search' : 'in this category for this store'}.</p>
                ) : (
                  <div data-testid="pos-item-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '0.75rem', maxHeight: '26rem', overflowY: 'auto', padding: '2px' }}>
                    {categoryServices.map((s) => {
                      const qty = lines.filter((l) => l.serviceId === s.id).reduce((n, l) => n + (Number(l.measure) || 0), 0)
                      return (
                        <button
                          key={s.id}
                          type="button"
                          data-testid={`pos-item-${s.id}`}
                          onClick={() => addService(s.id)}
                          disabled={editLocked}
                          style={{ display: 'grid', justifyItems: 'center', gap: '0.25rem', padding: '0.8rem 0.5rem', borderRadius: '0.6rem', border: qty ? '2px solid #1e40af' : '1px solid #e5e7eb', background: qty ? '#eff6ff' : 'white', cursor: editLocked ? 'not-allowed' : 'pointer', textAlign: 'center', position: 'relative' }}
                        >
                          {qty > 0 && <span style={{ position: 'absolute', top: 6, right: 8, fontSize: '0.75rem', fontWeight: 700, color: '#1e40af' }}>×{formatMeasure(qty)}</span>}
                          <span style={{ fontSize: '1.9rem', lineHeight: 1 }} aria-hidden>{iconFor(s.name)}</span>
                          <span style={{ fontWeight: 600, color: '#111827', fontSize: '0.85rem' }}>{s.name}</span>
                          {s.segment && (activeCategory !== 'DRY_CLEANING' || dcSegment === 'ALL' || search.trim()) && (
                            <span style={{ fontSize: '0.68rem', fontWeight: 600, color: '#475569', background: '#f1f5f9', borderRadius: 999, padding: '0.05rem 0.45rem' }}>{segmentLabel(s.segment)}</span>
                          )}
                          <span style={{ fontWeight: 700, color: '#047857', fontSize: '0.9rem' }}>
                            {formatINR(s.price)}
                            <span style={{ fontWeight: 500, color: '#64748b', fontSize: '0.75rem' }}> / {s.uom === 'KG' ? 'Kg' : 'pc'}</span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ---------------------------------------------------------- Order table */}
            {showCatalog && (
              <div style={card}>
                <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem', color: '#111827' }}>Order Details</h2>
                {computed.length === 0 ? (
                  <p style={{ color: '#6b7280', margin: 0 }}>No items yet. Tap items above to add them to the order.</p>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table data-testid="pos-order-table" style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900 }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid #e5e7eb' }}>
                          <th style={th}>Service Name</th>
                          <th style={th}>Name</th>
                          <th style={th}>UOM</th>
                          <th style={th}>No / Kg</th>
                          <th style={th}>No Of Clothes</th>
                          <th style={{ ...th, textAlign: 'right' }}>Price</th>
                          <th style={{ ...th, textAlign: 'right' }}>Total Price</th>
                          <th style={th}>Remark</th>
                          <th style={th}>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {computed.map((c, idx) => (
                          <tr key={c.line.key} data-testid={`pos-line-${idx}`} style={{ borderBottom: '1px solid #f3f4f6', background: c.error ? '#fff7ed' : undefined }}>
                            <td style={td}>{c.service ? posCategoryLabel(c.service.posCategory) : '—'}</td>
                            <td style={{ ...td, fontWeight: 600 }}>{c.service ? serviceLabel(c.service) : 'Unavailable item'}</td>
                            <td style={td}>{c.service?.uom === 'KG' ? 'Kg' : 'Nos'}</td>
                            <td style={td}>
                              <input
                                type="number"
                                inputMode="decimal"
                                min={c.service?.uom === 'KG' ? 0.01 : 1}
                                step={c.service?.uom === 'KG' ? 0.1 : 1}
                                aria-label={`No / Kg of ${c.service?.name ?? 'item'}`}
                                data-testid={`pos-measure-${idx}`}
                                value={c.line.measure}
                                disabled={editLocked}
                                onChange={(e) => patchLine(c.line.key, { measure: e.target.value })}
                                style={{ ...cell, width: '5.5rem', border: `1px solid ${c.error ? '#f97316' : '#d1d5db'}` }}
                              />
                              {c.error && <div role="alert" style={{ color: '#c2410c', fontSize: '0.7rem' }}>{c.error}</div>}
                            </td>
                            <td style={td}>
                              <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                step={1}
                                aria-label={`No Of Clothes for ${c.service?.name ?? 'item'}`}
                                data-testid={`pos-clothes-${idx}`}
                                placeholder={c.service?.uom === 'KG' ? 'e.g. 25' : 'optional'}
                                value={c.line.noOfClothes}
                                disabled={editLocked}
                                onChange={(e) => patchLine(c.line.key, { noOfClothes: e.target.value })}
                                style={{ ...cell, width: '6.5rem' }}
                              />
                            </td>
                            <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>{formatINR(c.service?.price ?? 0)}</td>
                            <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700 }}>{formatINR(c.total)}</td>
                            <td style={td}>
                              <input
                                aria-label={`Remark for ${c.service?.name ?? 'item'}`}
                                data-testid={`pos-remark-${idx}`}
                                placeholder="e.g. SMALL"
                                maxLength={120}
                                value={c.line.remark}
                                disabled={editLocked}
                                onChange={(e) => patchLine(c.line.key, { remark: e.target.value })}
                                style={{ ...cell, width: '8rem' }}
                              />
                            </td>
                            <td style={td}>
                              <button type="button" onClick={() => removeLine(c.line.key)} disabled={editLocked} aria-label={`Remove ${c.service?.name ?? 'item'}`} style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', fontSize: '1.1rem' }}>
                                🗑
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div style={{ marginTop: '1rem', display: 'grid', gap: '0.75rem', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', alignItems: 'start' }}>
                  <div>
                    <label htmlFor="walkin-notes" style={label}>Notes (optional)</label>
                    <input id="walkin-notes" value={notes} onChange={(e) => setNotes(e.target.value)} disabled={editLocked} maxLength={500} style={input} />
                  </div>
                  <div style={{ fontSize: '0.95rem', color: '#374151', display: 'grid', gap: '0.25rem' }}>
                    {appliedCoupon && (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Subtotal</span><span>{formatINR(previewTotal)}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', color: '#065f46' }}><span>Coupon {appliedCoupon.code}</span><span>-{formatINR(appliedCoupon.discount)}</span></div>
                      </>
                    )}
                    <div data-testid="pos-grand-total" style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '0.5rem', borderTop: '2px solid #e5e7eb', fontSize: '1.15rem', fontWeight: 700, color: '#111827' }}>
                      <span>Total ({computed.length} {computed.length === 1 ? 'line' : 'lines'}{totalClothes ? ` · ${totalClothes} clothes` : ''})</span>
                      <span>{formatINR(billTotal)}</span>
                    </div>
                  </div>
                </div>

                {submitError && (
                  <div role="alert" style={{ marginTop: '1rem', padding: '0.75rem 1rem', borderRadius: '0.5rem', backgroundColor: '#fef2f2', color: '#991b1b', fontSize: '0.9rem' }}>
                    Order was not created: {submitError}. You can safely try again — it will not create a duplicate.
                  </div>
                )}

                {!reviewing ? (
                  <button type="button" data-testid="pos-review" style={{ ...primaryBtn, width: '100%', marginTop: '1rem', opacity: canReview ? 1 : 0.5, cursor: canReview ? 'pointer' : 'not-allowed' }} disabled={!canReview} onClick={() => setReviewing(true)}>
                    Review Bill
                  </button>
                ) : (
                  <div style={{ marginTop: '1rem', padding: '1rem', borderRadius: '0.5rem', backgroundColor: '#f9fafb', border: '1px solid #e5e7eb' }}>
                    <p style={{ margin: '0 0 0.75rem', color: '#374151', fontSize: '0.9rem' }}>
                      Confirm order for <strong>{customer?.name}</strong> (+91 {normalizedPhone}) — {computed.length} {computed.length === 1 ? 'line' : 'lines'}, total <strong>{formatINR(billTotal)}</strong>
                      {appliedCoupon ? ` (after coupon ${appliedCoupon.code})` : ''}
                      {payMode !== 'LATER' ? ` · paid by ${payMode}` : ' · payment pending'}. The final bill uses the store&apos;s current prices
                      {appliedCoupon ? ' and re-checks the coupon' : ''}.
                    </p>
                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                      <button type="button" data-testid="pos-confirm" style={{ ...primaryBtn, opacity: submitting ? 0.6 : 1 }} disabled={submitting} onClick={confirmOrder}>
                        {submitting ? 'Creating order…' : 'Confirm & Create Order'}
                      </button>
                      <button type="button" style={secondaryBtn} disabled={submitting} onClick={() => setReviewing(false)}>
                        Edit
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </StoreAdminLayout>
  )
}

function BillTable({ bill }: { bill: WalkInBill }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <p style={{ margin: '0 0 0.75rem', color: '#374151', fontSize: '0.9rem' }}>
        Customer: <strong>{bill.customerName}</strong> · Store: {bill.storeName}
      </p>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
        <thead>
          <tr style={{ textAlign: 'left', color: '#6b7280', borderBottom: '1px solid #e5e7eb' }}>
            <th style={{ padding: '0.5rem 0.25rem' }}>Item</th>
            <th style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>Qty / Kg</th>
            <th style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>Price</th>
            <th style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>Total</th>
          </tr>
        </thead>
        <tbody>
          {bill.lines.map((l, i) => (
            <tr key={i} style={{ borderBottom: '1px solid #f3f4f6' }}>
              <td style={{ padding: '0.5rem 0.25rem' }}>
                {l.name}
                {(l.noOfClothes || l.remark) && (
                  <span style={{ display: 'block', color: '#64748b', fontSize: '0.78rem' }}>
                    {[l.noOfClothes ? `${l.noOfClothes} clothes` : null, l.remark].filter(Boolean).join(' · ')}
                  </span>
                )}
              </td>
              <td style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>{lineQuantityText(l)}</td>
              <td style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>{formatINR(l.unitPrice)}</td>
              <td style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>{formatINR(l.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.75rem', fontWeight: 700, fontSize: '1.05rem' }}>
        <span>Total</span>
        <span>{formatINR(bill.total)}</span>
      </div>
      {bill.discount > 0 && (
        <p style={{ margin: '0.35rem 0 0', color: '#065f46', fontSize: '0.85rem' }}>
          Includes {bill.couponCode ? `coupon ${bill.couponCode}` : 'discount'}: -{formatINR(bill.discount)} (subtotal {formatINR(bill.subtotal)})
        </p>
      )}
      <p style={{ margin: '0.5rem 0 0', color: '#6b7280', fontSize: '0.8rem' }}>
        Payment: {bill.paymentStatus}{bill.paymentMethod ? ` (${bill.paymentMethod})` : ''} · Status: {bill.status}
      </p>
    </div>
  )
}
