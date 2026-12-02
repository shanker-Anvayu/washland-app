"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import CustomerDashboardLayout from "@/components/CustomerDashboardLayout"
import { payWithRazorpay } from "@/lib/payments/client"
import { Button, Card, CardHeader, EmptyState, Select, buttonStyles } from "@/components/ui"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { Minus, Plus, ShoppingCart, Trash2, Tag, X } from "lucide-react"

type CartService = {
  id: string
  name: string
  description: string | null
  category: string
}

type CartItem = {
  id: string
  serviceId: string
  quantity: number
  unitPrice: number
  lineTotal: number
  service: CartService
}

type Cart = {
  id: string
  storeId: string | null
  currency: string
  subtotal: number
  items: CartItem[]
}

type Store = {
  id: string
  name: string
  city?: string
  state?: string
}

type Address = {
  id: string
  title: string
  street: string
  city: string
  state: string
  zipCode: string
  isDefault: boolean
}

export default function CustomerCartPage() {
  const [cart, setCart] = useState<Cart | null>(null)
  const [stores, setStores] = useState<Store[]>([])
  const [addresses, setAddresses] = useState<Address[]>([])
  const [selectedStoreId, setSelectedStoreId] = useState("")
  const [selectedAddressId, setSelectedAddressId] = useState("")
  const [loading, setLoading] = useState(true)
  const [savingStore, setSavingStore] = useState(false)
  const [checkingOut, setCheckingOut] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [userEmail, setUserEmail] = useState("")
  const [userName, setUserName] = useState("")
  // Coupon (preview only; the server re-validates and calculates the discount at checkout)
  const [couponInput, setCouponInput] = useState("")
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number; total: number } | null>(null)
  const [couponMessage, setCouponMessage] = useState<string | null>(null)
  const [applyingCoupon, setApplyingCoupon] = useState(false)
  // Payment + address extras: pay on delivery always works; no saved address is required.
  const [paymentMethods, setPaymentMethods] = useState<{ online: boolean; defaultMethod: "ONLINE" | "COD" } | null>(null)
  const [paymentMethod, setPaymentMethod] = useState<"COD" | "ONLINE">("COD")
  const [useNewAddress, setUseNewAddress] = useState(false)
  const [newAddr, setNewAddr] = useState({ street: "", city: "Hyderabad", state: "Telangana", pincode: "" })
  const [sameAsPickup, setSameAsPickup] = useState(true) // delivery = pickup address by default
  const [deliveryAddress, setDeliveryAddress] = useState("")

  const pageRef = useRef<HTMLDivElement>(null)
  const cartHasItems = (cart?.items.length || 0) > 0

  useGSAP(
    () => {
      if (loading) return
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap.from("[data-anim]", { y: 14, opacity: 0, duration: 0.4, stagger: 0.07, ease: "power2.out", clearProps: "all" })
      })
      return () => mm.revert()
    },
    { scope: pageRef, dependencies: [loading, cartHasItems] }
  )

  useEffect(() => {
    setUserEmail(localStorage.getItem("userEmail") || "")
    setUserName(localStorage.getItem("userName") || "Customer")
    void loadData()
    fetch("/api/payments/methods")
      .then((r) => r.json())
      .then((m) => {
        setPaymentMethods(m)
        setPaymentMethod(m.defaultMethod === "ONLINE" && m.online ? "ONLINE" : "COD")
      })
      .catch(() => setPaymentMethods({ online: false, defaultMethod: "COD" }))
  }, [])

  const newAddressValid = newAddr.street.trim().length > 0 && /^\d{6}$/.test(newAddr.pincode.trim()) && newAddr.city.trim().length > 0 && newAddr.state.trim().length > 0
  const addressReady = useNewAddress ? newAddressValid : Boolean(selectedAddressId)
  const deliveryReady = sameAsPickup || deliveryAddress.trim().length > 0
  const canContinue = cartHasItems && Boolean(cart?.storeId) && addressReady && deliveryReady

  // Washland has a single store: select it automatically so customers never get stuck on this step.
  useEffect(() => {
    if (cart && cartHasItems && !cart.storeId && stores.length === 1) {
      setSelectedStoreId(stores[0].id)
      void saveStoreSelection(stores[0].id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart?.id, cart?.storeId, cartHasItems, stores.length])

  const currencySymbol = useMemo(() => (cart?.currency === "INR" ? "Rs" : cart?.currency || ""), [cart?.currency])

  const loadData = async () => {
    setLoading(true)
    setError(null)
    try {
      const userId = localStorage.getItem("userId") || ""
      const userEmail = localStorage.getItem("userEmail") || ""
      const userRole = localStorage.getItem("userRole") || ""

      const [cartRes, storesRes, addressesRes] = await Promise.all([
        fetch("/api/customer/cart"),
        fetch("/api/public/stores"),
        fetch("/api/customer/addresses", {
          headers: {
          },
        }),
      ])

      if (cartRes.status === 401) {
        setError("Please sign in again to access your cart.")
        return
      }

      const cartData = await cartRes.json()
      if (!cartRes.ok) {
        setError(cartData.error || "Failed to load cart")
        return
      }

      const storesData = storesRes.ok ? await storesRes.json() : []
      const addressesData = addressesRes.ok ? await addressesRes.json() : { addresses: [] }
      const nextCart = cartData.cart as Cart | null
      setCart(nextCart)
      setSelectedStoreId(nextCart?.storeId || "")
      setStores(Array.isArray(storesData) ? storesData : [])
      const parsedAddresses = Array.isArray(addressesData?.addresses) ? addressesData.addresses : []
      setAddresses(parsedAddresses)

      const defaultAddress = parsedAddresses.find((address: Address) => address.isDefault)
      setSelectedAddressId(defaultAddress?.id || parsedAddresses[0]?.id || "")
      setUseNewAddress(parsedAddresses.length === 0)
    } catch (fetchError) {
      console.error("Error loading cart page data:", fetchError)
      setError("Failed to load cart")
    } finally {
      setLoading(false)
    }
  }

  const updateQuantity = async (itemId: string, quantity: number) => {
    if (quantity < 1) return

    const response = await fetch(`/api/customer/cart/items/${itemId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quantity }),
    })

    const data = await response.json()
    if (!response.ok) {
      setError(data.error || "Failed to update quantity")
      return
    }

    setCart(data.cart)
  }

  const removeItem = async (itemId: string) => {
    const response = await fetch(`/api/customer/cart/items/${itemId}`, {
      method: "DELETE",
    })

    const data = await response.json()
    if (!response.ok) {
      setError(data.error || "Failed to remove item")
      return
    }

    setCart(data.cart)
  }

  const saveStoreSelection = async (storeId: string = selectedStoreId) => {
    if (!storeId) return
    setSavingStore(true)
    setError(null)

    try {
      const response = await fetch("/api/customer/cart/select-store", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      })

      const data = await response.json()
      if (!response.ok) {
        setError(data.error || "Failed to select store")
        return
      }

      setCart(data.cart)
    } catch (saveError) {
      console.error("Error saving cart store:", saveError)
      setError("Failed to select store")
    } finally {
      setSavingStore(false)
    }
  }

  const getCheckoutStorageKey = () => (cart?.id ? `checkout_idempotency_${cart.id}` : "")

  const getOrCreateIdempotencyKey = () => {
    const storageKey = getCheckoutStorageKey()
    if (!storageKey) return ""

    const existing = localStorage.getItem(storageKey)
    if (existing) return existing

    const generated = crypto.randomUUID()
    localStorage.setItem(storageKey, generated)
    return generated
  }

  // A previewed discount is only valid for the cart it was calculated on.
  useEffect(() => {
    setAppliedCoupon(null)
  }, [cart?.subtotal])

  const handleApplyCoupon = async () => {
    const code = couponInput.trim()
    if (!code) return
    setApplyingCoupon(true)
    setCouponMessage(null)
    try {
      const response = await fetch("/api/customer/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.valid) {
        setAppliedCoupon(null)
        setCouponMessage(data.error || "Coupon could not be applied")
        return
      }
      setAppliedCoupon({ code: data.coupon.code, discount: data.discount, total: data.total })
      setCouponInput(data.coupon.code)
    } catch {
      setCouponMessage("Coupon could not be applied")
    } finally {
      setApplyingCoupon(false)
    }
  }

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null)
    setCouponMessage(null)
  }

  const handleCheckout = async () => {
    if (!cart || !addressReady) {
      setError("Please choose or enter your pickup address before checkout")
      return
    }

    setCheckingOut(true)
    setError(null)

    try {
      let addressId = selectedAddressId
      if (useNewAddress) {
        const created = await fetch("/api/customer/addresses", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "HOME",
            address: newAddr.street.trim(),
            city: newAddr.city.trim(),
            state: newAddr.state.trim(),
            pincode: newAddr.pincode.trim(),
            isDefault: addresses.length === 0,
          }),
        })
        const createdBody = await created.json().catch(() => ({}))
        if (!created.ok || !createdBody?.address?.id) {
          setError(createdBody?.error || "Could not save your address")
          return
        }
        addressId = createdBody.address.id
      }
      const idempotencyKey = getOrCreateIdempotencyKey()
      const response = await fetch("/api/customer/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          idempotencyKey,
          addressId,
          paymentMethod,
          ...(sameAsPickup ? {} : { deliveryAddress: deliveryAddress.trim() }),
          // Only the code is sent; the discount is calculated on the server.
          ...(appliedCoupon ? { couponCode: appliedCoupon.code } : {}),
        }),
      })

      const data = await response.json()
      if (!response.ok) {
        if (response.status === 401) {
          setError("Please sign in again to checkout.")
          return
        }
        if (data.couponError) {
          // Coupon became invalid (expired / limit reached). Nothing was charged or created.
          setAppliedCoupon(null)
          setCouponMessage(data.error || "Coupon is no longer valid")
          setError(`${data.error || "Coupon is no longer valid"} Remove it or try another code, then checkout again.`)
          return
        }
        setError(data.error || "Checkout failed")
        return
      }

      const storageKey = getCheckoutStorageKey()
      if (storageKey) {
        localStorage.removeItem(storageKey)
      }

      // Online payment (skipped for zero-value orders, which are confirmed immediately).
      if (data.paymentRequired && data.orderId) {
        const outcome = await payWithRazorpay("ORDER", data.orderId)
        if (outcome.status !== "paid") {
          // Order is saved; the customer can retry from the order page ("Pay now").
          window.location.href = `/customer/orders/${data.orderId}?payment=${outcome.status}`
          return
        }
      }

      window.location.href = "/customer/orders/current"
    } catch (checkoutError) {
      console.error("Checkout error:", checkoutError)
      setError("Checkout failed")
    } finally {
      setCheckingOut(false)
    }
  }

  return (
    <CustomerDashboardLayout currentPage="cart" userEmail={userEmail} userName={userName}>
      <div ref={pageRef} className="mx-auto max-w-5xl">
        <div data-anim className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-navy sm:text-3xl">My Cart</h1>
          <Link href="/book-service" className={buttonStyles({ variant: "secondary", size: "sm" })}>
            Add More Services
          </Link>
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-danger">
            {error}
          </div>
        )}

        {loading ? (
          <Card className="py-10 text-center text-slate-500" role="status">Loading cart...</Card>
        ) : !cartHasItems ? (
          <EmptyState
            title="Your cart is empty."
            icon={<ShoppingCart className="h-6 w-6" />}
            action={
              <Link href="/book-service" className={buttonStyles({ variant: "primary" })}>
                Browse Services
              </Link>
            }
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-start">
            <div className="space-y-4">
              <ul className="space-y-3">
                {cart?.items.map((item) => (
                  <li key={item.id} data-anim>
                    <Card className="flex flex-wrap items-center gap-x-4 gap-y-3 sm:flex-nowrap">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-navy">{item.service.name}</div>
                        <div className="text-sm text-slate-500">{item.service.description || item.service.category}</div>
                        <div className="mt-1 text-sm text-slate-600">
                          {currencySymbol} {item.unitPrice.toFixed(2)} each
                        </div>
                      </div>

                      <div className="flex items-center gap-1 rounded-lg border border-border">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.id, item.quantity - 1)}
                          disabled={item.quantity <= 1}
                          aria-label={`Decrease quantity of ${item.service.name}`}
                          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-l-lg text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Minus className="h-4 w-4" aria-hidden />
                        </button>
                        <span className="min-w-8 text-center text-sm font-semibold text-navy" aria-live="polite">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.id, item.quantity + 1)}
                          aria-label={`Increase quantity of ${item.service.name}`}
                          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-r-lg text-slate-600 hover:bg-slate-100"
                        >
                          <Plus className="h-4 w-4" aria-hidden />
                        </button>
                      </div>

                      <div className="ml-auto text-right">
                        <div className="font-bold text-navy">{currencySymbol} {item.lineTotal.toFixed(2)}</div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          className="mt-1 inline-flex cursor-pointer items-center gap-1 text-sm text-danger hover:underline"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden />
                          Remove
                        </button>
                      </div>
                    </Card>
                  </li>
                ))}
              </ul>

              {stores.length !== 1 && (
              <Card data-anim>
                <CardHeader title="Select Store" className="mb-3" />
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-48 flex-1">
                    <Select aria-label="Select Store" value={selectedStoreId} onChange={(e) => setSelectedStoreId(e.target.value)}>
                      <option value="">Choose a store</option>
                      {stores.map((store) => (
                        <option key={store.id} value={store.id}>
                          {store.name} {store.city ? `(${store.city}${store.state ? `, ${store.state}` : ""})` : ""}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <Button onClick={() => saveStoreSelection()} disabled={!selectedStoreId} loading={savingStore}>
                    {savingStore ? "Saving..." : "Save Store"}
                  </Button>
                </div>
              </Card>
              )}

              <Card data-anim>
                <CardHeader title="Pickup Address" className="mb-3" />
                {addresses.length > 0 && (
                  <Select
                    aria-label="Pickup Address"
                    value={useNewAddress ? "__new__" : selectedAddressId}
                    onChange={(e) => {
                      if (e.target.value === "__new__") setUseNewAddress(true)
                      else {
                        setUseNewAddress(false)
                        setSelectedAddressId(e.target.value)
                      }
                    }}
                  >
                    {addresses.map((address) => (
                      <option key={address.id} value={address.id}>
                        {address.title}: {address.street}, {address.city}, {address.state} {address.zipCode}
                      </option>
                    ))}
                    <option value="__new__">+ Enter a new address</option>
                  </Select>
                )}
                {useNewAddress && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <input
                      aria-label="Street address"
                      placeholder="House / flat no., street, area"
                      value={newAddr.street}
                      onChange={(e) => setNewAddr((a) => ({ ...a, street: e.target.value }))}
                      className="h-10 rounded-lg border border-border bg-surface px-3 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 sm:col-span-2"
                    />
                    <input aria-label="City" placeholder="City" value={newAddr.city} onChange={(e) => setNewAddr((a) => ({ ...a, city: e.target.value }))} className="h-10 rounded-lg border border-border bg-surface px-3 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30" />
                    <input aria-label="State" placeholder="State" value={newAddr.state} onChange={(e) => setNewAddr((a) => ({ ...a, state: e.target.value }))} className="h-10 rounded-lg border border-border bg-surface px-3 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30" />
                    <input
                      aria-label="Pincode"
                      inputMode="numeric"
                      placeholder="Pincode (6 digits)"
                      value={newAddr.pincode}
                      onChange={(e) => setNewAddr((a) => ({ ...a, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) }))}
                      className="h-10 rounded-lg border border-border bg-surface px-3 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  </div>
                )}

                <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm text-navy">
                  <input
                    type="checkbox"
                    checked={sameAsPickup}
                    onChange={(e) => setSameAsPickup(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-border text-primary focus:ring-primary"
                  />
                  <span>
                    <span className="font-medium">Same as pickup address</span>
                    <span className="block text-slate-500">Deliver your clothes back to the pickup address.</span>
                  </span>
                </label>
                {!sameAsPickup && (
                  <input
                    aria-label="Delivery address"
                    placeholder="Delivery address (house / flat no., street, area, pincode)"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    className="mt-3 h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                )}
              </Card>

              <Card data-anim>
                <CardHeader title="Payment" className="mb-3" />
                <div className="space-y-2" role="radiogroup" aria-label="Payment method">
                  <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${paymentMethod === "COD" ? "border-primary bg-sky-50 ring-1 ring-primary" : "border-border"}`}>
                    <input type="radio" name="payment" checked={paymentMethod === "COD"} onChange={() => setPaymentMethod("COD")} className="mt-0.5 h-4 w-4 text-primary focus:ring-primary" />
                    <span>
                      <span className="font-medium text-navy">Pay on delivery</span>
                      <span className="block text-slate-500">Pay by cash or UPI when your clothes are delivered.</span>
                    </span>
                  </label>
                  {paymentMethods?.online && (
                    <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${paymentMethod === "ONLINE" ? "border-primary bg-sky-50 ring-1 ring-primary" : "border-border"}`}>
                      <input type="radio" name="payment" checked={paymentMethod === "ONLINE"} onChange={() => setPaymentMethod("ONLINE")} className="mt-0.5 h-4 w-4 text-primary focus:ring-primary" />
                      <span>
                        <span className="font-medium text-navy">Pay online</span>
                        <span className="block text-slate-500">UPI, cards and net banking.</span>
                      </span>
                    </label>
                  )}
                </div>
              </Card>
            </div>

            <aside data-anim className="space-y-4 lg:sticky lg:top-24">
              <Card>
                <label htmlFor="cart-coupon" className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-navy">
                  <Tag className="h-4 w-4 text-primary" aria-hidden />
                  Coupon code
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    id="cart-coupon"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    disabled={Boolean(appliedCoupon) || applyingCoupon}
                    placeholder="Enter code"
                    autoComplete="off"
                    className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 text-sm uppercase text-navy placeholder:text-slate-400 placeholder:normal-case focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
                  />
                  {appliedCoupon ? (
                    <Button variant="secondary" onClick={handleRemoveCoupon} leftIcon={<X className="h-4 w-4" aria-hidden />}>
                      Remove
                    </Button>
                  ) : (
                    <Button
                      onClick={handleApplyCoupon}
                      disabled={!couponInput.trim() || !cart || cart.items.length === 0}
                      loading={applyingCoupon}
                    >
                      {applyingCoupon ? "Checking…" : "Apply"}
                    </Button>
                  )}
                </div>
                {appliedCoupon && (
                  <p role="status" className="mt-2 text-sm text-emerald-700">
                    {appliedCoupon.code} applied: you save {currencySymbol} {appliedCoupon.discount.toFixed(2)}. Final amount is confirmed at checkout.
                  </p>
                )}
                {couponMessage && !appliedCoupon && (
                  <p role="alert" className="mt-2 text-sm text-danger">
                    {couponMessage}
                  </p>
                )}
              </Card>

              <Card>
                <h2 className="mb-3 text-base font-semibold text-navy">Order Summary</h2>
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-600">Subtotal</dt>
                    <dd className="font-semibold text-navy">{currencySymbol} {(cart?.subtotal || 0).toFixed(2)}</dd>
                  </div>
                  {appliedCoupon && (
                    <>
                      <div className="flex justify-between gap-3 text-emerald-700">
                        <dt>Coupon ({appliedCoupon.code})</dt>
                        <dd className="font-medium">-{currencySymbol} {appliedCoupon.discount.toFixed(2)}</dd>
                      </div>
                      <div className="flex justify-between gap-3 border-t border-border pt-2 text-base">
                        <dt className="font-semibold text-navy">Total</dt>
                        <dd className="font-bold text-navy">{currencySymbol} {appliedCoupon.total.toFixed(2)}</dd>
                      </div>
                    </>
                  )}
                </dl>
                <Button size="lg" className="mt-4 w-full" disabled={!canContinue} loading={checkingOut} onClick={handleCheckout}>
                  {checkingOut ? "Processing..." : paymentMethod === "ONLINE" ? "Continue to Payment" : "Place Order"}
                </Button>
                {!canContinue && (
                  <p className="mt-2 text-xs text-slate-500">Choose or enter your pickup address to continue.</p>
                )}
              </Card>
            </aside>
          </div>
        )}
      </div>
    </CustomerDashboardLayout>
  )
}
