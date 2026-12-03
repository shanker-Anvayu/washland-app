"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import { AlertTriangle, Building2, Check, Loader2, LocateFixed, Minus, Phone, Plus, Search, ShoppingCart, Trash2 } from "lucide-react"
import CustomerDashboardLayout from "@/components/CustomerDashboardLayout"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { Badge, Button, Card, EmptyState, Input, Select, buttonStyles, cn } from "@/components/ui"
import { payWithRazorpay } from "@/lib/payments/client"
import { SERVICE_GROUPS, groupOfService, unitOfService, type ServiceGroupKey } from "@/lib/service-groups"

interface CatalogService {
  id: string
  name: string
  description?: string
  category?: string
  price?: string
  basePrice?: number
  effectivePrice?: number
}

interface SavedAddress {
  id: string
  street: string
  city: string
  state: string
  zipCode: string
  isDefault?: boolean
}

interface BookingDetails {
  street: string
  city: string
  state: string
  pincode: string
  pickupDate: string
  pickupTime: string
  sameAsPickup: boolean
  deliveryAddress: string
  specialInstructions: string
  paymentMethod: "" | "COD" | "ONLINE"
}

const CART_KEY = "wl:cart"
const DETAILS_KEY = "wl:booking"
const IDEMPOTENCY_KEY = "wl:booking:idem"

const emptyDetails: BookingDetails = {
  street: "",
  city: "Hyderabad",
  state: "Telangana",
  pincode: "",
  pickupDate: "",
  pickupTime: "",
  sameAsPickup: true, // checked by default: delivery goes to the pickup address
  deliveryAddress: "",
  specialInstructions: "",
  paymentMethod: "",
}

const TIME_SLOTS = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00"]
const timeLabel = (t: string) => {
  const h = Number(t.slice(0, 2))
  return `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "AM" : "PM"}`
}
const todayISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

const textareaClass =
  "block w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-navy placeholder:text-slate-400 " +
  "focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"

export default function BookServicePage() {
  const router = useRouter()
  const pageRef = useRef<HTMLDivElement>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)
  const [locateMsg, setLocateMsg] = useState<string | null>(null)
  const { data: session, status } = useSession()
  const isCustomer = status === "authenticated" && session?.user?.role === "CUSTOMER"
  const userName = [session?.user?.firstName, session?.user?.lastName].filter(Boolean).join(" ") || "Customer"

  const [services, setServices] = useState<CatalogService[]>([])
  const [servicesLoading, setServicesLoading] = useState(true)
  const [servicesError, setServicesError] = useState<string | null>(null)
  const [serviceSearch, setServiceSearch] = useState("")
  const [sortBy, setSortBy] = useState<"recommended" | "price-asc" | "price-desc" | "name-asc">("recommended")

  // Cart + booking details live in localStorage so a guest keeps everything across sign-in / sign-up.
  const [cart, setCart] = useState<Record<string, number>>({})
  const [details, setDetails] = useState<BookingDetails>(emptyDetails)
  const [hydrated, setHydrated] = useState(false)

  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([])
  const [paymentMethods, setPaymentMethods] = useState<{ online: boolean; cod: boolean; defaultMethod: "ONLINE" | "COD" } | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [showAuthPrompt, setShowAuthPrompt] = useState(false)
  const [placing, setPlacing] = useState(false)

  // ---- hydrate draft from localStorage
  useEffect(() => {
    try {
      const savedCart = JSON.parse(localStorage.getItem(CART_KEY) || "{}")
      if (savedCart && typeof savedCart === "object") {
        const clean: Record<string, number> = {}
        for (const [id, q] of Object.entries(savedCart)) if (Number.isInteger(q) && (q as number) > 0) clean[id] = q as number
        setCart(clean)
      }
      const savedDetails = JSON.parse(localStorage.getItem(DETAILS_KEY) || "null")
      if (savedDetails && typeof savedDetails === "object") setDetails({ ...emptyDetails, ...savedDetails })
    } catch {
      /* ignore corrupt drafts */
    }
    setHydrated(true)
  }, [])

  useEffect(() => {
    if (!hydrated) return
    localStorage.setItem(CART_KEY, JSON.stringify(cart))
  }, [cart, hydrated])

  useEffect(() => {
    if (!hydrated) return
    localStorage.setItem(DETAILS_KEY, JSON.stringify(details))
  }, [details, hydrated])

  // ---- catalog
  useEffect(() => {
    const fetchServices = async () => {
      try {
        const response = await fetch("/api/services")
        if (!response.ok) throw new Error("Failed to fetch services")
        const data = await response.json()
        setServices(Array.isArray(data) ? data : [])
      } catch (err: any) {
        // /api/services needs the database. Fall back to /api/pricing, which serves the same active services.
        try {
          const res = await fetch("/api/pricing")
          if (!res.ok) throw new Error("Failed to fetch pricing")
          const json = await res.json()
          const rows: Array<{ id: string; title?: string; description?: string; price?: number }> = Array.isArray(json?.data) ? json.data : []
          if (rows.length === 0) throw new Error("No pricing returned")
          setServices(
            rows.map((row) => ({
              id: row.id,
              name: row.title || "Service",
              description: row.description,
              basePrice: Number(row.price ?? 0),
              effectivePrice: Number(row.price ?? 0),
            }))
          )
          return
        } catch {
          setServicesError(err.message || "Failed to load services")
        }
      } finally {
        setServicesLoading(false)
      }
    }
    fetchServices()
  }, [])

  // ---- payment methods (pay on delivery always; online once Razorpay keys exist)
  useEffect(() => {
    fetch("/api/payments/methods")
      .then((r) => r.json())
      .then((m) => setPaymentMethods(m))
      .catch(() => setPaymentMethods({ online: false, cod: true, defaultMethod: "COD" }))
  }, [])

  useEffect(() => {
    if (!paymentMethods) return
    setDetails((d) => {
      const valid = d.paymentMethod === "COD" || (d.paymentMethod === "ONLINE" && paymentMethods.online)
      return valid ? d : { ...d, paymentMethod: paymentMethods.defaultMethod }
    })
  }, [paymentMethods])

  // ---- saved addresses for signed-in customers (optional shortcut; never required)
  useEffect(() => {
    if (!isCustomer) return
    fetch("/api/customer/addresses")
      .then((r) => (r.ok ? r.json() : { addresses: [] }))
      .then((data) => {
        const list: SavedAddress[] = Array.isArray(data?.addresses) ? data.addresses : []
        setSavedAddresses(list)
        setDetails((d) => {
          if (d.street || list.length === 0) return d
          const a = list.find((x) => x.isDefault) || list[0]
          return { ...d, street: a.street, city: a.city, state: a.state, pincode: a.zipCode }
        })
      })
      .catch(() => {})
  }, [isCustomer])

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap.from(".js-book-head > *", { opacity: 0, y: 16, duration: 0.6, stagger: 0.1, ease: "power2.out", clearProps: "all" })
      })
      return () => mm.revert()
    },
    { scope: pageRef }
  )

  // jump to a group when arriving from the landing page (/book-service#dry-cleaning)
  useEffect(() => {
    if (servicesLoading || !window.location.hash) return
    const el = document.getElementById(window.location.hash.slice(1))
    if (el) setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 150)
  }, [servicesLoading])

  const priceOf = (s: CatalogService) => {
    if (typeof s.effectivePrice === "number") return s.effectivePrice
    if (typeof s.basePrice === "number") return s.basePrice
    const m = (s.price || "").replace(/,/g, "").match(/(\d+(\.\d+)?)/)
    return m ? Number(m[1]) : 0
  }
  const priceLabel = (s: CatalogService) => {
    const unit = unitOfService(s.name)
    return `₹${priceOf(s).toLocaleString("en-IN")}${unit ? ` / ${unit}` : ""}`
  }

  const grouped = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase()
    const filtered = services.filter((s) => !q || `${s.name} ${s.description || ""} ${s.category || ""}`.toLowerCase().includes(q))
    const byGroup = new Map<ServiceGroupKey, CatalogService[]>()
    for (const s of filtered) {
      const g = groupOfService({ name: s.name, category: s.category })
      byGroup.set(g, [...(byGroup.get(g) || []), s])
    }
    const sorter = (g: ServiceGroupKey) => (a: CatalogService, b: CatalogService) => {
      if (sortBy === "price-asc") return priceOf(a) - priceOf(b)
      if (sortBy === "price-desc") return priceOf(b) - priceOf(a)
      if (sortBy === "name-asc") return a.name.localeCompare(b.name)
      // recommended: Wash & Fold per kg surfaces first, then cheapest first
      if (g === "wash-fold") {
        const ak = unitOfService(a.name) === "kg" ? 0 : 1
        const bk = unitOfService(b.name) === "kg" ? 0 : 1
        if (ak !== bk) return ak - bk
      }
      return priceOf(a) - priceOf(b)
    }
    return SERVICE_GROUPS.map((group) => ({
      group,
      items: [...(byGroup.get(group.key) || [])].sort(sorter(group.key)),
    }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [services, serviceSearch, sortBy])

  const matchCount = grouped.reduce((n, g) => n + g.items.length, 0)

  const cartLines = useMemo(
    () =>
      Object.entries(cart)
        .map(([id, qty]) => ({ service: services.find((s) => s.id === id), qty }))
        .filter((l): l is { service: CatalogService; qty: number } => Boolean(l.service)),
    [cart, services]
  )
  const cartCount = cartLines.reduce((n, l) => n + l.qty, 0)
  const estimate = cartLines.reduce((sum, l) => sum + priceOf(l.service) * l.qty, 0)
  const hasPerKg = cartLines.some((l) => unitOfService(l.service.name) === "kg")

  const addToCart = (id: string) => setCart((c) => ({ ...c, [id]: (c[id] || 0) + 1 }))
  const setQty = (id: string, qty: number) =>
    setCart((c) => {
      const next = { ...c }
      if (qty <= 0) delete next[id]
      else next[id] = Math.min(qty, 99)
      return next
    })

  const setField = (name: keyof BookingDetails, value: string | boolean) => {
    setFormError(null)
    setFieldError(null)
    setDetails((d) => ({ ...d, [name]: value }))
  }

  const validate = (): { message: string; field: string | null } | null => {
    if (cartCount === 0) return { message: "Add at least one service to your cart.", field: null }
    if (!details.street.trim()) return { message: "Please enter your pickup address.", field: "street" }
    if (!details.city.trim() || !details.state.trim()) return { message: "Please enter the city and state for pickup.", field: details.city.trim() ? "state" : "city" }
    if (!/^[0-9]{6}$/.test(details.pincode.trim())) return { message: "Please enter a valid 6-digit pincode.", field: "pincode" }
    if (!details.pickupDate) return { message: "Please choose a pickup date to continue.", field: "pickupDate" }
    if (!details.pickupTime) return { message: "Please choose a pickup time.", field: "pickupTime" }
    if (!details.sameAsPickup && !details.deliveryAddress.trim()) return { message: "Please enter the delivery address, or tick 'Same as pickup address'.", field: "deliveryAddress" }
    return null
  }

  // Optional: fill the pickup address from the browser's location (reverse-geocoded with OpenStreetMap).
  const useCurrentLocation = () => {
    setLocateMsg(null)
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocateMsg("Location isn't available in this browser. Please type your address.")
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${latitude}&lon=${longitude}`,
            { headers: { Accept: "application/json" } }
          )
          if (!res.ok) throw new Error("geocode failed")
          const data = await res.json()
          const a = data?.address || {}
          const street = [a.house_number, a.road || a.pedestrian || a.footway, a.neighbourhood || a.suburb || a.residential]
            .filter(Boolean)
            .join(", ")
          const city = a.city || a.town || a.village || a.city_district || a.county || a.state_district || ""
          const pincode = String(a.postcode || "").replace(/[^0-9]/g, "").slice(0, 6)
          if (!street && !city && !pincode) throw new Error("empty")
          setFormError(null)
          setFieldError(null)
          setDetails((d) => ({
            ...d,
            street: street || data?.display_name?.split(",").slice(0, 3).join(",").trim() || d.street,
            city: city || d.city,
            state: a.state || d.state,
            pincode: pincode || d.pincode,
          }))
          setLocateMsg("Location filled in. Please add your flat / house number if it's missing.")
        } catch {
          setLocateMsg("We couldn't work out the address from your location. Please type it in.")
        } finally {
          setLocating(false)
        }
      },
      (err) => {
        setLocating(false)
        setLocateMsg(
          err.code === err.PERMISSION_DENIED
            ? "Location permission was denied. No problem, just type your address below."
            : "We couldn't get your location. Please type your address below."
        )
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    )
  }

  // Smoothly bring the offending field into view, focus it and flash a highlight ring.
  const focusField = (name: string) => {
    const el = document.querySelector<HTMLElement>(`[name="${name}"]`)
    if (!el) return
    const section = document.getElementById("pickup-details") ?? el
    section.scrollIntoView({ behavior: "smooth", block: "center" })
    window.setTimeout(() => {
      el.focus({ preventScroll: true })
      el.classList.add("ring-4", "ring-sky-300", "!border-sky-500")
      window.setTimeout(() => el.classList.remove("ring-4", "ring-sky-300", "!border-sky-500"), 3000)
    }, 500)
  }

  // ---- place order
  const handlePlaceOrder = async () => {
    const problem = validate()
    if (problem) {
      setFormError(problem.message)
      setFieldError(problem.field)
      setShowAuthPrompt(false)
      if (problem.field) focusField(problem.field)
      return
    }
    setFieldError(null)
    if (!isCustomer) {
      // Everything is already saved in localStorage; ask for sign-in only now.
      setFormError(null)
      setShowAuthPrompt(true)
      return
    }

    setPlacing(true)
    setFormError(null)
    try {
      const json = async (res: Response) => res.json().catch(() => ({}))

      // Independent lookups run in parallel instead of one after another.
      router.prefetch("/customer/orders")
      const [storesRes, cartRes, addrRes] = await Promise.all([
        fetch("/api/public/stores"),
        fetch("/api/customer/cart"),
        fetch("/api/customer/addresses"),
      ])
      if (cartRes.status === 401) throw new Error("Please sign in again to place your order.")
      const stores = await json(storesRes)
      const storeId = Array.isArray(stores) ? stores[0]?.id : null
      if (!storeId) throw new Error("No store is available right now. Please try again shortly.")
      const existing = (await json(cartRes))?.cart?.items || []
      const addrList: SavedAddress[] = (await json(addrRes))?.addresses || []

      // 1. Reset the server cart to exactly what is in this booking.
      await Promise.all(existing.map((item: { id: string }) => fetch(`/api/customer/cart/items/${item.id}`, { method: "DELETE" })))
      const addLine = async (line: (typeof cartLines)[number]) => {
        const r = await fetch("/api/customer/cart/items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ serviceId: line.service.id, quantity: line.qty }),
        })
        if (!r.ok) throw new Error((await json(r)).error || `Could not add ${line.service.name} to your order.`)
      }
      // First add alone (it may create the cart), the rest together.
      if (cartLines.length) await addLine(cartLines[0])
      await Promise.all(cartLines.slice(1).map(addLine))

      // 2. Pickup address: reuse an identical saved one, otherwise save it. Runs alongside store selection.
      const selectStore = async () => {
        const sel = await fetch("/api/customer/cart/select-store", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ storeId }),
        })
        if (!sel.ok) throw new Error((await json(sel)).error || "Could not prepare your order.")
      }
      const resolveAddress = async (): Promise<string> => {
        const same = addrList.find(
          (a) => a.street.trim().toLowerCase() === details.street.trim().toLowerCase() && a.zipCode === details.pincode.trim()
        )
        if (same) return same.id
        const created = await fetch("/api/customer/addresses", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "HOME",
            address: details.street.trim(),
            city: details.city.trim(),
            state: details.state.trim(),
            pincode: details.pincode.trim(),
            isDefault: addrList.length === 0,
          }),
        })
        const body = await json(created)
        if (!created.ok || !body?.address?.id) throw new Error(body?.error || "Could not save your pickup address.")
        return body.address.id
      }
      const [, addressId] = await Promise.all([selectStore(), resolveAddress()])

      // 3. Checkout (the same idempotency key is reused if the attempt is retried).
      let idem = localStorage.getItem(IDEMPOTENCY_KEY)
      if (!idem) {
        idem = crypto.randomUUID()
        localStorage.setItem(IDEMPOTENCY_KEY, idem)
      }
      const pickupDate = new Date(`${details.pickupDate}T${details.pickupTime}:00`).toISOString()
      const checkout = await fetch("/api/customer/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: idem,
          addressId,
          pickupDate,
          specialInstructions: details.specialInstructions,
          // Delivery goes to the pickup address unless the customer unticked "Same as pickup address".
          ...(details.sameAsPickup ? {} : { deliveryAddress: details.deliveryAddress }),
          paymentMethod: details.paymentMethod || paymentMethods?.defaultMethod || "COD",
        }),
      })
      const order = await json(checkout)
      if (!checkout.ok) throw new Error(order?.error || "We could not place your order. Please try again.")

      localStorage.removeItem(IDEMPOTENCY_KEY)
      localStorage.removeItem(CART_KEY)
      localStorage.setItem(DETAILS_KEY, JSON.stringify({ ...details, pickupDate: "", pickupTime: "", specialInstructions: "" }))

      if (order.paymentRequired && order.orderId) {
        const outcome = await payWithRazorpay("ORDER", order.orderId)
        router.push(`/customer/orders/${order.orderId}?payment=${outcome.status}`)
        return
      }
      // Keep the "Placing Order..." state until the order page takes over.
      router.push(`/customer/orders/${order.orderId}`)
    } catch (err: any) {
      setFormError(err?.message || "We could not place your order. Please try again.")
      setPlacing(false)
    }
  }

  const authNext = encodeURIComponent("/book-service")

  const bookingForm = (
    <div ref={pageRef} className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="js-book-head mx-auto mb-10 max-w-3xl text-center">
        <h1 className="text-3xl font-bold tracking-tight text-navy sm:text-4xl">Book Your Service</h1>
        <p className="mt-3 text-lg text-slate-600">
          {isCustomer
            ? `Welcome back, ${userName}! Add your services and schedule a convenient pickup.`
            : "Add your services, tell us where to pick up, and sign in only when you place the order."}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-sm">
          <span className="inline-flex items-center gap-1.5 text-slate-700">
            <ShoppingCart className="h-4 w-4" aria-hidden /> In cart: <strong>{cartCount}</strong>
          </span>
          <span className="text-slate-300" aria-hidden>&bull;</span>
          <a href="tel:+919888477748" className="inline-flex items-center gap-1.5 text-slate-700 hover:text-primary">
            <Phone className="h-4 w-4" aria-hidden /> +91 98884 77748
          </a>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="space-y-6">
          {/* Service Selection */}
          <Card>
            <h2 className="mb-4 text-xl font-semibold text-navy">Select Services</h2>
            <div className="mb-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
                <Input
                  type="text"
                  aria-label="Search services"
                  leftIcon={<Search className="h-4 w-4" aria-hidden />}
                  placeholder="Search services"
                  value={serviceSearch}
                  onChange={(e) => setServiceSearch(e.target.value)}
                />
                <Select aria-label="Sort services" value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}>
                  <option value="recommended">Sort: Recommended</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                  <option value="name-asc">Name: A to Z</option>
                </Select>
              </div>
              <nav aria-label="Service groups" className="flex flex-wrap gap-2">
                {SERVICE_GROUPS.map((g) => (
                  <a
                    key={g.key}
                    href={`#${g.key}`}
                    className="rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-slate-700 hover:border-primary hover:text-primary"
                  >
                    {g.title}
                  </a>
                ))}
              </nav>
            </div>

            {servicesLoading ? (
              <div className="grid gap-3 sm:grid-cols-2" aria-busy="true">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div key={index} className="h-28 animate-pulse rounded-xl border border-border bg-slate-50" />
                ))}
              </div>
            ) : servicesError ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-8 text-center" role="alert">
                <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-danger" aria-hidden />
                <p className="mb-4 text-danger">{servicesError}</p>
                <Button variant="danger" onClick={() => window.location.reload()}>Retry</Button>
              </div>
            ) : services.length === 0 ? (
              <EmptyState title="No services are available right now." description="Please try again later or contact support." />
            ) : matchCount === 0 && serviceSearch ? (
              <EmptyState
                title="No services match your search."
                action={<Button variant="secondary" size="sm" onClick={() => setServiceSearch("")}>Clear search</Button>}
              />
            ) : (
              <div className="space-y-8">
                {grouped.map(({ group, items }, gi) => {
                  if (items.length === 0) return null
                  return (
                    <section key={group.key} id={group.key} className="scroll-mt-24" aria-labelledby={`${group.key}-title`}>
                      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <h3 id={`${group.key}-title`} className="text-lg font-semibold text-navy">
                          <span className="mr-2 font-mono text-xs text-slate-400">{String(gi + 1).padStart(2, "0")}</span>
                          {group.title}
                        </h3>
                        {group.startingAt && <span className="text-sm font-semibold text-sky-700">Starting at {group.startingAt}</span>}
                      </div>
                      <p className="mb-3 text-sm text-slate-600">{group.blurb}</p>

                      <div className="grid gap-3 sm:grid-cols-2">
                        {items.map((service) => {
                          const qty = cart[service.id] || 0
                          return (
                            <div
                              key={service.id}
                              className={cn(
                                "flex flex-col gap-2 rounded-xl border p-4 transition-colors",
                                qty > 0 ? "border-primary bg-sky-50 ring-1 ring-primary" : "border-border bg-surface hover:border-slate-300"
                              )}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <h4 className="text-base font-semibold text-navy">{service.name}</h4>
                                <span className="shrink-0 text-sm font-semibold text-sky-700">{priceLabel(service)}</span>
                              </div>
                              {service.description && <p className="text-sm text-slate-600">{service.description}</p>}
                              <div className="mt-auto pt-1">
                                {qty === 0 ? (
                                  <Button size="sm" onClick={() => addToCart(service.id)} leftIcon={<Plus className="h-4 w-4" aria-hidden />}>
                                    Add to cart
                                  </Button>
                                ) : (
                                  <div className="inline-flex items-center gap-2" role="group" aria-label={`${service.name} quantity`}>
                                    <Button size="sm" variant="secondary" aria-label={`Remove one ${service.name}`} onClick={() => setQty(service.id, qty - 1)}>
                                      <Minus className="h-4 w-4" aria-hidden />
                                    </Button>
                                    <span className="min-w-8 text-center text-sm font-semibold tabular-nums text-navy" aria-live="polite">{qty}</span>
                                    <Button size="sm" variant="secondary" aria-label={`Add one more ${service.name}`} onClick={() => setQty(service.id, qty + 1)}>
                                      <Plus className="h-4 w-4" aria-hidden />
                                    </Button>
                                    <span className="ml-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                                      <Check className="h-3.5 w-3.5" aria-hidden /> In cart
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </section>
                  )
                })}
              </div>
            )}
          </Card>

          {/* Pickup */}
          <Card id="pickup-details" className="scroll-mt-28">
            <h2 className="mb-4 text-xl font-semibold text-navy">Pickup Date & Address</h2>
            <div className="grid gap-4">
              {savedAddresses.length > 0 && (
                <Select
                  label="Use a saved address"
                  value=""
                  onChange={(e) => {
                    const a = savedAddresses.find((x) => x.id === e.target.value)
                    if (a) setDetails((d) => ({ ...d, street: a.street, city: a.city, state: a.state, pincode: a.zipCode }))
                  }}
                >
                  <option value="">Choose a saved address…</option>
                  {savedAddresses.map((a) => (
                    <option key={a.id} value={a.id}>{`${a.street}, ${a.city} ${a.zipCode}`}</option>
                  ))}
                </Select>
              )}
              <div className="relative">
              <button
                type="button"
                onClick={useCurrentLocation}
                disabled={locating}
                data-testid="use-location"
                className="absolute right-0 top-0 z-10 inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold text-sky-700 hover:bg-sky-50 disabled:opacity-70"
              >
                {locating ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <LocateFixed className="h-3.5 w-3.5" aria-hidden />}
                {locating ? "Locating..." : "Use Current Location"}
              </button>
              <Input
                type="text"
                label="Pickup Address *"
                name="street"
                value={details.street}
                onChange={(e) => setField("street", e.target.value)}
                placeholder="House / flat no., street, area"
                autoComplete="street-address"
              />
              {locateMsg && <p role="status" className="mt-1 text-xs text-slate-500">{locateMsg}</p>}
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <Input type="text" label="City *" name="city" value={details.city} onChange={(e) => setField("city", e.target.value)} autoComplete="address-level2" />
                <Input type="text" label="State *" name="state" value={details.state} onChange={(e) => setField("state", e.target.value)} autoComplete="address-level1" />
                <Input
                  type="text"
                  inputMode="numeric"
                  label="Pincode *"
                  name="pincode"
                  value={details.pincode}
                  onChange={(e) => setField("pincode", e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="500034"
                  autoComplete="postal-code"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input type="date" label="Pickup Date *" name="pickupDate" min={todayISO()} error={fieldError === "pickupDate" ? "Choose your pickup date to continue" : undefined} value={details.pickupDate} onChange={(e) => setField("pickupDate", e.target.value)} />
                <Select label="Pickup Time *" name="pickupTime" value={details.pickupTime} onChange={(e) => setField("pickupTime", e.target.value)}>
                  <option value="">Select time</option>
                  {TIME_SLOTS.map((t) => (
                    <option key={t} value={t}>{timeLabel(t)}</option>
                  ))}
                </Select>
              </div>
            </div>
          </Card>

          {/* Delivery */}
          <Card>
            <h2 className="mb-4 text-xl font-semibold text-navy">Delivery Information</h2>
            <label className="flex cursor-pointer items-start gap-3 text-sm text-navy">
              <input
                type="checkbox"
                name="sameAsPickup"
                checked={details.sameAsPickup}
                onChange={(e) => setField("sameAsPickup", e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-border text-primary focus:ring-primary"
              />
              <span>
                <span className="font-medium">Same as pickup address</span>
                <span className="block text-slate-500">We&apos;ll deliver your clothes back to the address you entered above.</span>
              </span>
            </label>
            {!details.sameAsPickup && (
              <div className="mt-4">
                <Input
                  type="text"
                  label="Delivery Address *"
                  name="deliveryAddress"
                  value={details.deliveryAddress}
                  onChange={(e) => setField("deliveryAddress", e.target.value)}
                  placeholder="House / flat no., street, area, pincode"
                />
              </div>
            )}
          </Card>

          {/* Payment */}
          <Card>
            <h2 className="mb-4 text-xl font-semibold text-navy">Payment</h2>
            <div className="space-y-3" role="radiogroup" aria-label="Payment method">
              {([
                { value: "COD", title: "Pay on delivery", desc: "Pay by cash or UPI when your clothes are delivered.", enabled: true },
                { value: "ONLINE", title: "Pay online", desc: "UPI, cards and net banking.", enabled: Boolean(paymentMethods?.online) },
              ] as const)
                .filter((m) => m.enabled)
                .map((m) => (
                  <label
                    key={m.value}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-xl border p-4 text-sm transition-colors",
                      details.paymentMethod === m.value ? "border-primary bg-sky-50 ring-1 ring-primary" : "border-border bg-surface hover:border-slate-300"
                    )}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      value={m.value}
                      checked={details.paymentMethod === m.value}
                      onChange={() => setField("paymentMethod", m.value)}
                      className="mt-0.5 h-4 w-4 border-border text-primary focus:ring-primary"
                    />
                    <span>
                      <span className="font-medium text-navy">{m.title}</span>
                      <span className="block text-slate-500">{m.desc}</span>
                    </span>
                  </label>
                ))}
              {paymentMethods && !paymentMethods.online && (
                <p className="text-xs text-slate-500">Online payment (UPI / cards) is coming soon.</p>
              )}
            </div>
          </Card>

          {/* Special Instructions */}
          <Card>
            <h2 className="mb-4 text-xl font-semibold text-navy">Special Instructions</h2>
            <label htmlFor="specialInstructions" className="mb-1.5 block text-sm font-medium text-navy">
              Additional Notes (Optional)
            </label>
            <textarea
              id="specialInstructions"
              name="specialInstructions"
              value={details.specialInstructions}
              onChange={(e) => setField("specialInstructions", e.target.value)}
              placeholder="Any special care instructions, stain details, or other notes..."
              rows={4}
              className={cn(textareaClass, "resize-y")}
            />
          </Card>
        </div>

        {/* Summary */}
        <aside className="lg:sticky lg:top-24">
          <Card>
            <h2 className="mb-3 text-xl font-semibold text-navy">Your Cart</h2>
            {cartLines.length === 0 ? (
              <p className="text-sm text-slate-500">Your cart is empty. Add a service to get started.</p>
            ) : (
              <ul className="mb-3 divide-y divide-border text-sm">
                {cartLines.map(({ service, qty }) => (
                  <li key={service.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="font-medium text-navy">{service.name}</p>
                      <p className="text-xs text-slate-500">{priceLabel(service)} × {qty}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="tabular-nums text-slate-700">₹{(priceOf(service) * qty).toLocaleString("en-IN")}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${service.name}`}
                        onClick={() => setQty(service.id, 0)}
                        className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-danger"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="mb-1 flex items-center justify-between text-sm">
              <span className="text-slate-600">Items</span>
              <Badge tone="primary">{cartCount}</Badge>
            </div>
            <div className="mb-4 flex items-center justify-between border-t border-border pt-3">
              <span className="text-sm font-medium text-navy">Estimated total</span>
              <span className="text-lg font-bold tabular-nums text-navy">₹{estimate.toLocaleString("en-IN")}</span>
            </div>
            {hasPerKg && <p className="-mt-2 mb-3 text-xs text-slate-500">Per-kg items are billed on the weight confirmed at pickup.</p>}

            {formError && (
              <div role="alert" className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-danger">{formError}</div>
            )}

            {showAuthPrompt && !isCustomer && (
              <div role="status" className="mb-3 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
                <p className="font-semibold">Almost done!</p>
                <p className="mt-1">Sign in or create an account to confirm your order. Your cart and pickup details are saved.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href={`/auth/signin?next=${authNext}`} className={buttonStyles({ variant: "primary", size: "sm" })}>Sign In</Link>
                  <Link href={`/auth/signup?next=${authNext}`} className={buttonStyles({ variant: "secondary", size: "sm" })}>Create Account</Link>
                </div>
              </div>
            )}

            <Button type="button" size="lg" className="w-full" loading={placing} onClick={handlePlaceOrder} disabled={placing || status === "loading"}>
              {placing ? "Placing Order..." : "Place Order"}
            </Button>
            <p className="mt-3 text-center text-sm text-slate-500">
              {isCustomer ? "You'll be able to track your order from your account." : "You only need to sign in at this final step."}
            </p>
          </Card>
        </aside>
      </div>
    </div>
  )

  // Signed-in customers get the customer layout (sidebar); guests see the standalone public page.
  if (isCustomer) {
    return (
      <CustomerDashboardLayout currentPage="book-service" userEmail={session?.user?.email || ""} userName={userName}>
        {bookingForm}
      </CustomerDashboardLayout>
    )
  }

  return <div className="min-h-screen bg-background">{bookingForm}</div>
}
