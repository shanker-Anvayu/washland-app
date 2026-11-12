"use client"

import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useToast } from '@/components/ToastProvider'
import StoreAdminLayout from '@/components/StoreAdminLayout'
import { formatINR, normalizeIndianMobile, type WalkInBill } from '@/lib/walk-in'
import PhoneOtp, { type OtpVerified } from '@/components/otp/PhoneOtp'

interface Service {
  id: string
  name: string
  category: string
  price: number
}

interface Line {
  serviceId: string
  quantity: number
}

interface CreatedResult {
  duplicate: boolean
  order: { id: string; orderNumber: string; status: string; paymentStatus: string }
  bill: WalkInBill
  whatsapp: { mode: string; phone: string; message: string; url: string }
}

type WhatsAppState = 'idle' | 'opened' | 'blocked' | 'copied'

function newIdempotencyKey() {
  try {
    return `walkin-${crypto.randomUUID()}`
  } catch {
    return `walkin-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  }
}

const card: CSSProperties = {
  backgroundColor: 'white',
  borderRadius: '0.75rem',
  padding: '1.5rem',
  boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)',
  border: '1px solid #e5e7eb',
}
const input: CSSProperties = {
  width: '100%',
  padding: '0.625rem 0.75rem',
  border: '1px solid #d1d5db',
  borderRadius: '0.5rem',
  fontSize: '0.95rem',
  boxSizing: 'border-box',
}
const label: CSSProperties = { display: 'block', fontSize: '0.875rem', fontWeight: 500, color: '#374151', marginBottom: '0.375rem' }
const qtyBtn: CSSProperties = {
  width: '2rem',
  height: '2rem',
  borderRadius: '0.375rem',
  border: '1px solid #d1d5db',
  backgroundColor: 'white',
  cursor: 'pointer',
  fontSize: '1rem',
  lineHeight: 1,
}
const primaryBtn: CSSProperties = {
  backgroundColor: '#1e40af',
  color: 'white',
  border: 'none',
  borderRadius: '0.5rem',
  padding: '0.75rem 1.25rem',
  fontWeight: 600,
  cursor: 'pointer',
  fontSize: '0.95rem',
}
const secondaryBtn: CSSProperties = {
  backgroundColor: 'white',
  color: '#374151',
  border: '1px solid #d1d5db',
  borderRadius: '0.5rem',
  padding: '0.75rem 1.25rem',
  fontWeight: 500,
  cursor: 'pointer',
  fontSize: '0.95rem',
}
const whatsappBtn: CSSProperties = { ...primaryBtn, backgroundColor: '#16a34a' }

export default function WalkInOrderPage() {
  const router = useRouter()
  const toast = useToast()
  const { data: session, status: sessionStatus } = useSession()

  const [userRole, setUserRole] = useState('')
  const [userEmail, setUserEmail] = useState('')
  const [userName, setUserName] = useState('')
  const [storeId, setStoreId] = useState('')
  const [storeName, setStoreName] = useState('')

  const [services, setServices] = useState<Service[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')

  const [lines, setLines] = useState<Line[]>([])
  const [customerName, setCustomerName] = useState('')
  const [phone, setPhone] = useState('')
  const [notes, setNotes] = useState('')
  // Mobile verification (required before services/billing): an OTP token bound to this employee + store,
  // or a customer whose number was verified earlier (no new OTP).
  const [walkInOtp, setWalkInOtp] = useState<OtpVerified | null>(null)
  const [knownCustomer, setKnownCustomer] = useState<{ phone: string; name: string } | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey)

  const [created, setCreated] = useState<CreatedResult | null>(null)
  const [waState, setWaState] = useState<WhatsAppState>('idle')

  // Role/email come from the NextAuth session (the /admin layout already requires it).
  // localStorage roles are cleared by AuthProvider during a full page reload, so they are
  // not reliable here; the store chosen at login is still read from localStorage first.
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
        setServices(
          (data.services || [])
            .filter((s: any) => Boolean(s.isAvailable))
            .map((s: any) => ({
              id: s.id,
              name: s.name,
              category: s.category || 'General',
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

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? services.filter((s) => s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q)) : services
  }, [services, search])

  // Preview bill — uses the store's effective prices; the server recomputes on confirm.
  const billLines = lines
    .map((l) => {
      const s = serviceById.get(l.serviceId)
      return s ? { ...l, name: s.name, unitPrice: s.price, lineTotal: s.price * l.quantity } : null
    })
    .filter(Boolean) as Array<Line & { name: string; unitPrice: number; lineTotal: number }>
  const previewTotal = billLines.reduce((sum, l) => sum + l.lineTotal, 0)
  const itemCount = billLines.reduce((sum, l) => sum + l.quantity, 0)

  const normalizedPhone = normalizeIndianMobile(phone)
  const nameValid = customerName.trim().length >= 2
  const customerVerified = Boolean(normalizedPhone) && (Boolean(walkInOtp && walkInOtp.phone === `+91${normalizedPhone}`) || knownCustomer?.phone === normalizedPhone)
  const canReview = billLines.length > 0 && nameValid && customerVerified

  const editLocked = reviewing || submitting
  const servicesLocked = editLocked || !customerVerified

  // Coupon (store admins may APPLY eligible coupons; the server recalculates on confirm).
  const [couponInput, setCouponInput] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number; total: number } | null>(null)
  const [couponMessage, setCouponMessage] = useState('')
  const [applyingCoupon, setApplyingCoupon] = useState(false)
  const couponBasis = JSON.stringify([lines, normalizedPhone])
  useEffect(() => {
    // Items or customer changed: the previewed discount may no longer be valid.
    setAppliedCoupon(null)
  }, [couponBasis])

  async function applyCoupon() {
    const code = couponInput.trim()
    if (!code || billLines.length === 0) return
    setApplyingCoupon(true)
    setCouponMessage('')
    try {
      const res = await fetch('/api/admin/orders/walk-in/coupon-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId, code, phone, items: lines.map((l) => ({ serviceId: l.serviceId, quantity: l.quantity })) }),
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

  const billTotal = appliedCoupon ? appliedCoupon.total : previewTotal

  function addService(id: string) {
    setLines((prev) =>
      prev.some((l) => l.serviceId === id)
        ? prev.map((l) => (l.serviceId === id ? { ...l, quantity: l.quantity + 1 } : l))
        : [...prev, { serviceId: id, quantity: 1 }]
    )
  }
  function setQty(id: string, qty: number) {
    if (!Number.isFinite(qty)) return
    const q = Math.floor(qty)
    if (q <= 0) return removeLine(id)
    setLines((prev) => prev.map((l) => (l.serviceId === id ? { ...l, quantity: Math.min(q, 1000) } : l)))
  }
  function removeLine(id: string) {
    setLines((prev) => prev.filter((l) => l.serviceId !== id))
  }

  async function confirmOrder() {
    if (!canReview || submitting) return
    setSubmitting(true)
    setSubmitError('')
    try {
      const res = await fetch('/api/admin/orders/walk-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId,
          customerName: customerName.trim(),
          phone,
          notes,
          idempotencyKey,
          ...(walkInOtp && !(knownCustomer?.phone === normalizedPhone) ? { otpToken: walkInOtp.token } : {}),
          items: lines.map((l) => ({ serviceId: l.serviceId, quantity: l.quantity })),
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
        setKnownCustomer(null)
        setReviewing(false)
      }
      if (!res.ok || !data?.success) throw new Error(data?.error || `Request failed (${res.status})`)
      setCreated(data as CreatedResult)
      setWaState('idle')
      toast.success('Walk-in order created', `Order ${data.order.orderNumber} saved.`)
    } catch (err) {
      // Keep the same idempotency key so a retry can never create a second order.
      setSubmitError(err instanceof Error ? err.message : 'Failed to create order')
    } finally {
      setSubmitting(false)
    }
  }

  function openWhatsApp() {
    if (!created) return
    const win = window.open(created.whatsapp.url, '_blank', 'noopener,noreferrer')
    setWaState(win === null ? 'blocked' : 'opened')
  }

  async function copyBill() {
    if (!created) return
    try {
      await navigator.clipboard.writeText(created.whatsapp.message)
      setWaState('copied')
    } catch {
      toast.error('Copy failed', 'Select the bill text and copy it manually.')
    }
  }

  function startNew() {
    setLines([])
    setCustomerName('')
    setPhone('')
    setNotes('')
    setWalkInOtp(null)
    setKnownCustomer(null)
    setReviewing(false)
    setSubmitError('')
    setCreated(null)
    setWaState('idle')
    setCouponInput('')
    setAppliedCoupon(null)
    setCouponMessage('')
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

  return (
    <StoreAdminLayout
      userRole={userRole}
      userName={userName || 'Store Admin'}
      userEmail={userEmail}
      storeName={storeName}
      onSignOut={handleSignOut}
    >
      <div style={{ padding: '2rem', maxWidth: '80rem', margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
          <div>
            <h1 style={{ fontSize: '1.875rem', fontWeight: 700, color: '#111827', margin: 0 }}>New Walk-in Order</h1>
            <p style={{ color: '#6b7280', margin: '0.25rem 0 0' }}>
              For customers who bring clothes to the store{storeName ? ` · ${storeName}` : ''}
            </p>
          </div>
          <button type="button" style={secondaryBtn} onClick={() => router.push('/admin/orders')}>
            ← Back to Orders
          </button>
        </div>

        {created ? (
          /* ---------- Success + WhatsApp bill ---------- */
          <div style={{ display: 'grid', gap: '1.5rem', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
            <div style={card}>
              <div style={{ padding: '0.75rem 1rem', borderRadius: '0.5rem', backgroundColor: '#ecfdf5', color: '#065f46', marginBottom: '1rem' }}>
                ✓ {created.duplicate ? 'This order was already created — showing the saved order.' : 'Walk-in order created successfully.'}
              </div>
              <p style={{ margin: '0 0 0.25rem', color: '#6b7280', fontSize: '0.875rem' }}>Order ID</p>
              <p style={{ margin: '0 0 1rem', fontSize: '1.375rem', fontWeight: 700, color: '#111827', wordBreak: 'break-all' }}>
                {created.order.orderNumber}
              </p>
              <BillTable bill={created.bill} />

              <div style={{ marginTop: '1.5rem', borderTop: '1px solid #e5e7eb', paddingTop: '1.25rem' }}>
                <h3 style={{ margin: '0 0 0.5rem', fontSize: '1rem', color: '#111827' }}>Send bill on WhatsApp</h3>
                <p style={{ margin: '0 0 1rem', color: '#6b7280', fontSize: '0.875rem' }}>
                  This opens WhatsApp with the bill pre-filled for +91 {created.whatsapp.phone}. Press <strong>Send</strong> in WhatsApp to deliver it.
                  The order is already saved — you can retry this as often as needed.
                </p>
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <button type="button" style={whatsappBtn} onClick={openWhatsApp}>
                    Open WhatsApp to send bill
                  </button>
                  <button type="button" style={secondaryBtn} onClick={copyBill}>
                    Copy bill text
                  </button>
                </div>
                <div role="status" style={{ marginTop: '0.875rem', fontSize: '0.875rem' }}>
                  {waState === 'opened' && (
                    <span style={{ color: '#065f46' }}>
                      WhatsApp opened with the bill. Delivery is not confirmed until you press Send in WhatsApp.
                    </span>
                  )}
                  {waState === 'blocked' && (
                    <span style={{ color: '#b91c1c' }}>
                      Your browser blocked the WhatsApp window.{' '}
                      <a href={created.whatsapp.url} target="_blank" rel="noopener noreferrer" style={{ color: '#1e40af' }}>
                        Click here to open WhatsApp
                      </a>{' '}
                      or copy the bill text.
                    </span>
                  )}
                  {waState === 'copied' && <span style={{ color: '#065f46' }}>Bill text copied to clipboard.</span>}
                  {waState === 'idle' && <span style={{ color: '#92400e' }}>Bill not sent yet.</span>}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '1.5rem' }}>
                <button type="button" style={primaryBtn} onClick={startNew}>
                  New Walk-in Order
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
          <div style={{ display: 'grid', gap: '1.5rem', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', alignItems: 'start' }}>
            {/* ---------- Left: services ---------- */}
            <div style={card}>
              <h2 style={{ margin: '0 0 1rem', fontSize: '1.125rem', color: '#111827' }}>2. Select clothes / services</h2>
              {!customerVerified && (
                <p data-testid="walkin-verify-first" style={{ margin: '0 0 0.75rem', padding: '0.5rem 0.75rem', background: '#fef3c7', borderRadius: '0.5rem', color: '#92400e', fontSize: '0.85rem' }}>
                  Verify the customer&apos;s mobile number first (step 1).
                </p>
              )}
              <input
                type="search"
                placeholder="Search services…"
                aria-label="Search services"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                disabled={servicesLocked}
                style={{ ...input, marginBottom: '1rem' }}
              />
              {loading ? (
                <p style={{ color: '#6b7280' }}>Loading services…</p>
              ) : loadError ? (
                <p role="alert" style={{ color: '#b91c1c' }}>{loadError}</p>
              ) : filteredServices.length === 0 ? (
                <p style={{ color: '#6b7280' }}>No available services found for this store.</p>
              ) : (
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.5rem', maxHeight: '28rem', overflowY: 'auto' }}>
                  {filteredServices.map((s) => {
                    const inBill = lines.find((l) => l.serviceId === s.id)
                    return (
                      <li key={s.id}>
                        <button
                          type="button"
                          onClick={() => addService(s.id)}
                          disabled={servicesLocked}
                          style={{
                            width: '100%',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '1rem',
                            padding: '0.75rem 1rem',
                            borderRadius: '0.5rem',
                            border: inBill ? '2px solid #1e40af' : '1px solid #e5e7eb',
                            backgroundColor: inBill ? '#eff6ff' : 'white',
                            cursor: servicesLocked ? 'not-allowed' : 'pointer',
                            opacity: !customerVerified ? 0.55 : 1,
                            textAlign: 'left',
                          }}
                        >
                          <span>
                            <span style={{ display: 'block', fontWeight: 500, color: '#111827' }}>{s.name}</span>
                            <span style={{ fontSize: '0.8rem', color: '#6b7280' }}>{s.category}</span>
                          </span>
                          <span style={{ whiteSpace: 'nowrap', fontWeight: 600, color: '#111827' }}>
                            {formatINR(s.price)}
                            {inBill && <span style={{ marginLeft: '0.5rem', color: '#1e40af' }}>×{inBill.quantity}</span>}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>

            {/* ---------- Right: customer + bill ---------- */}
            <div style={{ display: 'grid', gap: '1.5rem' }}>
              <div style={card}>
                <h2 style={{ margin: '0 0 1rem', fontSize: '1.125rem', color: '#111827' }}>1. Customer details &amp; mobile verification</h2>
                <div style={{ display: 'grid', gap: '1rem' }}>
                  <div>
                    <label htmlFor="walkin-name" style={label}>Customer name *</label>
                    <input
                      id="walkin-name"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      disabled={editLocked}
                      maxLength={100}
                      autoComplete="off"
                      style={input}
                    />
                  </div>
                  <div>
                    <label htmlFor="walkin-phone" style={label}>WhatsApp / mobile number *</label>
                    <input
                      id="walkin-phone"
                      type="tel"
                      inputMode="tel"
                      placeholder="10-digit mobile number"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      disabled={editLocked}
                      autoComplete="off"
                      aria-invalid={phone !== '' && !normalizedPhone}
                      style={{ ...input, borderColor: phone !== '' && !normalizedPhone ? '#dc2626' : '#d1d5db' }}
                    />
                    {phone !== '' && !normalizedPhone && (
                      <p style={{ color: '#b91c1c', fontSize: '0.8rem', margin: '0.25rem 0 0' }}>Enter a valid 10-digit Indian mobile number.</p>
                    )}
                    {normalizedPhone && knownCustomer?.phone === normalizedPhone ? (
                      <p data-testid="walkin-known-customer" style={{ color: '#047857', fontSize: '0.85rem', margin: '0.4rem 0 0', fontWeight: 500 }}>
                        ✓ Verified customer{knownCustomer.name ? `: ${knownCustomer.name}` : ''} — no OTP needed
                      </p>
                    ) : normalizedPhone && storeId && !editLocked ? (
                      <PhoneOtp
                        phone={phone}
                        purpose="WALK_IN"
                        storeId={storeId}
                        verified={walkInOtp && walkInOtp.phone === `+91${normalizedPhone}` ? walkInOtp : null}
                        onVerified={setWalkInOtp}
                        onAlreadyVerified={(name) => setKnownCustomer({ phone: normalizedPhone, name })}
                        disabled={!nameValid}
                        sendLabel={nameValid ? 'Verify mobile (send OTP)' : 'Enter name, then verify mobile'}
                      />
                    ) : null}
                  </div>
                  <div>
                    <label htmlFor="walkin-notes" style={label}>Notes (optional)</label>
                    <input id="walkin-notes" value={notes} onChange={(e) => setNotes(e.target.value)} disabled={editLocked} maxLength={500} style={input} />
                  </div>
                </div>
              </div>

              <div style={card}>
                <h2 style={{ margin: '0 0 1rem', fontSize: '1.125rem', color: '#111827' }}>3. Bill</h2>
                {billLines.length === 0 ? (
                  <p style={{ color: '#6b7280', margin: 0 }}>No items yet. Select services on the left.</p>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                      <thead>
                        <tr style={{ textAlign: 'left', color: '#6b7280', borderBottom: '1px solid #e5e7eb' }}>
                          <th style={{ padding: '0.5rem 0.25rem' }}>Item</th>
                          <th style={{ padding: '0.5rem 0.25rem' }}>Qty</th>
                          <th style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>Price</th>
                          <th style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>Total</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {billLines.map((l) => (
                          <tr key={l.serviceId} style={{ borderBottom: '1px solid #f3f4f6' }}>
                            <td style={{ padding: '0.5rem 0.25rem', color: '#111827' }}>{l.name}</td>
                            <td style={{ padding: '0.5rem 0.25rem' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                                <button type="button" style={qtyBtn} aria-label={`Decrease ${l.name}`} disabled={editLocked} onClick={() => setQty(l.serviceId, l.quantity - 1)}>−</button>
                                <input
                                  type="number"
                                  min={1}
                                  max={1000}
                                  aria-label={`Quantity of ${l.name}`}
                                  value={l.quantity}
                                  disabled={editLocked}
                                  onChange={(e) => setQty(l.serviceId, Number(e.target.value))}
                                  style={{ ...input, width: '3.75rem', padding: '0.375rem', textAlign: 'center' }}
                                />
                                <button type="button" style={qtyBtn} aria-label={`Increase ${l.name}`} disabled={editLocked} onClick={() => setQty(l.serviceId, l.quantity + 1)}>+</button>
                              </div>
                            </td>
                            <td style={{ padding: '0.5rem 0.25rem', textAlign: 'right', whiteSpace: 'nowrap' }}>{formatINR(l.unitPrice)}</td>
                            <td style={{ padding: '0.5rem 0.25rem', textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 600 }}>{formatINR(l.lineTotal)}</td>
                            <td style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>
                              <button
                                type="button"
                                onClick={() => removeLine(l.serviceId)}
                                disabled={editLocked}
                                aria-label={`Remove ${l.name}`}
                                style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', fontSize: '0.85rem' }}
                              >
                                Remove
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div style={{ marginTop: '1rem' }}>
                  <label htmlFor="walkin-coupon" style={label}>Coupon code (optional)</label>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <input
                      id="walkin-coupon"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      disabled={editLocked || Boolean(appliedCoupon) || applyingCoupon}
                      placeholder="Enter code"
                      autoComplete="off"
                      style={{ ...input, flex: '1 1 160px', width: 'auto', textTransform: 'uppercase' }}
                    />
                    {appliedCoupon ? (
                      <button type="button" style={secondaryBtn} disabled={editLocked} onClick={() => { setAppliedCoupon(null); setCouponMessage('') }}>
                        Remove
                      </button>
                    ) : (
                      <button
                        type="button"
                        style={{ ...secondaryBtn, opacity: !couponInput.trim() || billLines.length === 0 || applyingCoupon ? 0.5 : 1 }}
                        disabled={editLocked || !couponInput.trim() || billLines.length === 0 || applyingCoupon}
                        onClick={applyCoupon}
                      >
                        {applyingCoupon ? 'Checking…' : 'Apply'}
                      </button>
                    )}
                  </div>
                  {couponMessage && !appliedCoupon && (
                    <p role="alert" style={{ color: '#b91c1c', fontSize: '0.8rem', margin: '0.35rem 0 0' }}>{couponMessage}</p>
                  )}
                </div>

                {appliedCoupon && (
                  <div style={{ marginTop: '1rem', fontSize: '0.95rem', color: '#374151', display: 'grid', gap: '0.25rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Subtotal</span>
                      <span>{formatINR(previewTotal)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#065f46' }}>
                      <span>Coupon {appliedCoupon.code}</span>
                      <span>-{formatINR(appliedCoupon.discount)}</span>
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '1rem', paddingTop: '1rem', borderTop: '2px solid #e5e7eb', fontSize: '1.125rem', fontWeight: 700, color: '#111827' }}>
                  <span>Total ({itemCount} {itemCount === 1 ? 'item' : 'items'})</span>
                  <span>{formatINR(billTotal)}</span>
                </div>

                {submitError && (
                  <div role="alert" style={{ marginTop: '1rem', padding: '0.75rem 1rem', borderRadius: '0.5rem', backgroundColor: '#fef2f2', color: '#991b1b', fontSize: '0.9rem' }}>
                    Order was not created: {submitError}. You can safely try again — it will not create a duplicate.
                  </div>
                )}

                {!reviewing ? (
                  <button
                    type="button"
                    style={{ ...primaryBtn, width: '100%', marginTop: '1rem', opacity: canReview ? 1 : 0.5, cursor: canReview ? 'pointer' : 'not-allowed' }}
                    disabled={!canReview}
                    onClick={() => setReviewing(true)}
                  >
                    Review Bill
                  </button>
                ) : (
                  <div style={{ marginTop: '1rem', padding: '1rem', borderRadius: '0.5rem', backgroundColor: '#f9fafb', border: '1px solid #e5e7eb' }}>
                    <p style={{ margin: '0 0 0.75rem', color: '#374151', fontSize: '0.9rem' }}>
                      Confirm walk-in order for <strong>{customerName.trim()}</strong> (+91 {normalizedPhone}) — {itemCount}{' '}
                      {itemCount === 1 ? 'item' : 'items'}, total <strong>{formatINR(billTotal)}</strong>
                      {appliedCoupon ? ` (after coupon ${appliedCoupon.code})` : ''}. The final bill uses the store's current prices
                      {appliedCoupon ? ' and re-checks the coupon' : ''}.
                    </p>
                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                      <button type="button" style={{ ...primaryBtn, opacity: submitting ? 0.6 : 1 }} disabled={submitting} onClick={confirmOrder}>
                        {submitting ? 'Creating order…' : 'Confirm & Create Order'}
                      </button>
                      <button type="button" style={secondaryBtn} disabled={submitting} onClick={() => setReviewing(false)}>
                        Edit
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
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
            <th style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>Qty</th>
            <th style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>Price</th>
            <th style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>Total</th>
          </tr>
        </thead>
        <tbody>
          {bill.lines.map((l, i) => (
            <tr key={i} style={{ borderBottom: '1px solid #f3f4f6' }}>
              <td style={{ padding: '0.5rem 0.25rem' }}>{l.name}</td>
              <td style={{ padding: '0.5rem 0.25rem', textAlign: 'right' }}>{l.quantity}</td>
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
        Payment: {bill.paymentStatus} · Status: {bill.status}
      </p>
    </div>
  )
}
