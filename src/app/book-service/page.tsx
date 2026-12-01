"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import Link from "next/link"
import { AlertTriangle, Check, Search, ShoppingCart, Phone } from "lucide-react"
import { useRouter } from 'next/navigation'
import CustomerDashboardLayout from '@/components/CustomerDashboardLayout'
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { Badge, Button, Card, EmptyState, Input, Select, buttonStyles, cn } from "@/components/ui"

interface CatalogService {
  id: string
  name: string
  description?: string
  category?: string
  price?: string
  basePrice?: number
  effectivePrice?: number
}

export default function BookServicePage() {
  const router = useRouter()
  const pageRef = useRef<HTMLDivElement>(null)
  const [selectedServices, setSelectedServices] = useState<string[]>([])
  const [addingItemByService, setAddingItemByService] = useState<Record<string, boolean>>({})
  const [cartNotice, setCartNotice] = useState<string | null>(null)
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [userInfo, setUserInfo] = useState<{name?: string, email?: string}>({})
  const [services, setServices] = useState<CatalogService[]>([])
  const [servicesLoading, setServicesLoading] = useState(true)
  const [servicesError, setServicesError] = useState<string | null>(null)
  const [serviceSearch, setServiceSearch] = useState("")
  const [selectedCategory, setSelectedCategory] = useState("all")
  const [priceFilter, setPriceFilter] = useState<"all" | "under-100" | "under-250" | "under-500" | "above-500">("all")
  const [sortBy, setSortBy] = useState<"relevance" | "price-asc" | "price-desc" | "name-asc">("relevance")
  const [showAllServices, setShowAllServices] = useState(false)
  const [formData, setFormData] = useState({
    pickupAddress: "",
    pickupDate: "",
    pickupTime: "",
    deliveryAddress: "",
    specialInstructions: ""
  })

  useEffect(() => {
    // Check if user is logged in
    const userRole = localStorage.getItem('userRole')
    const userId = localStorage.getItem('userId')
    const userEmail = localStorage.getItem('userEmail')
    const userName = localStorage.getItem('userName')
    const savedSelection = localStorage.getItem('bookService:selectedServices')

    if (savedSelection) {
      try {
        const parsed = JSON.parse(savedSelection)
        if (Array.isArray(parsed)) {
          setSelectedServices(parsed)
        }
      } catch (error) {
        console.error('Failed to parse saved service selection', error)
      }
    }

    if (userRole && userId) {
      setIsLoggedIn(true)
      setUserInfo({
        name: userName || 'Customer',
        email: userEmail || ''
      })
    }
  }, [])

  useEffect(() => {
    localStorage.setItem('bookService:selectedServices', JSON.stringify(selectedServices))
  }, [selectedServices])

  useEffect(() => {
    // Fetch services from API
    const fetchServices = async () => {
      try {
        const response = await fetch('/api/services')
        if (!response.ok) {
          throw new Error('Failed to fetch services')
        }
        const data = await response.json()
        setServices(data)
      } catch (err: any) {
        // Not an error for the user: /api/services needs the database. Fall back to /api/pricing,
        // which serves the same active services (or the built-in default price list).
        console.warn('Primary services endpoint unavailable, using /api/pricing:', err)
        try {
          const res = await fetch('/api/pricing')
          if (!res.ok) throw new Error('Failed to fetch pricing')
          const json = await res.json()
          const rows: Array<{ id: string; title?: string; description?: string; price?: number }> =
            Array.isArray(json?.data) ? json.data : []
          if (rows.length === 0) throw new Error('No pricing returned')
          setServices(
            rows.map((row) => ({
              id: row.id,
              name: row.title || 'Service',
              description: row.description,
              price: `From INR ${Number(row.price ?? 0)}`,
              basePrice: Number(row.price ?? 0),
              effectivePrice: Number(row.price ?? 0),
            }))
          )
          return
        } catch (fallbackErr) {
          console.warn('Pricing fallback failed:', fallbackErr)
        }
        setServicesError(err.message || 'Failed to load services')
        // Last resort: built-in default services
        setServices([
          { id: "dry-cleaning", name: "Dry Cleaning", price: "From ₹600", description: "Professional dry cleaning for delicate fabrics" },
          { id: "laundry", name: "Laundry Service", price: "From ₹44/kg", description: "Wash, dry, and fold service" },
          { id: "alterations", name: "Alterations", price: "From ₹1200", description: "Expert tailoring and alterations" },
          { id: "shoe-cleaning", name: "Shoe Cleaning", price: "From ₹600", description: "Professional shoe cleaning and care" },
          { id: "comforter", name: "Comforter Cleaning", price: "From ₹1,800", description: "Deep cleaning for bedding" },
          { id: "wedding-dress", name: "Wedding Dress Care", price: "From ₹10,500", description: "Specialized cleaning and preservation" }
        ])
      } finally {
        setServicesLoading(false)
      }
    }

    fetchServices()
  }, [])

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap.from(".js-book-head > *", { opacity: 0, y: 16, duration: 0.6, stagger: 0.1, ease: "power2.out", clearProps: "all" })
      })
      return () => mm.revert()
    },
    { scope: pageRef, dependencies: [isLoggedIn] }
  )

  const handleServiceToggle = (serviceId: string) => {
    setSelectedServices(prev => 
      prev.includes(serviceId) 
        ? prev.filter(id => id !== serviceId)
        : [...prev, serviceId]
    )
  }

  const getNumericPrice = (service: CatalogService) => {
    if (typeof service.effectivePrice === "number") return service.effectivePrice
    if (typeof service.basePrice === "number") return service.basePrice
    const priceText = service.price || ""
    const matched = priceText.replace(/,/g, "").match(/(\d+(\.\d+)?)/)
    return matched ? Number(matched[1]) : 0
  }

  const categories = useMemo(() => {
    const values = new Set<string>()
    services.forEach((service) => {
      const category = service.category?.trim()
      if (category) values.add(category)
    })
    return ["all", ...Array.from(values).sort((a, b) => a.localeCompare(b))]
  }, [services])

  const filteredServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase()
    const filtered = services.filter((service) => {
      if (selectedCategory !== "all" && (service.category || "").toLowerCase() !== selectedCategory.toLowerCase()) {
        return false
      }

      const numericPrice = getNumericPrice(service)
      if (priceFilter === "under-100" && numericPrice >= 100) return false
      if (priceFilter === "under-250" && numericPrice >= 250) return false
      if (priceFilter === "under-500" && numericPrice >= 500) return false
      if (priceFilter === "above-500" && numericPrice <= 500) return false

      if (!q) return true
      const haystack = `${service.name} ${service.description || ""} ${service.category || ""}`.toLowerCase()
      return haystack.includes(q)
    })

    const sorted = [...filtered]
    if (sortBy === "price-asc") {
      sorted.sort((a, b) => getNumericPrice(a) - getNumericPrice(b))
    } else if (sortBy === "price-desc") {
      sorted.sort((a, b) => getNumericPrice(b) - getNumericPrice(a))
    } else if (sortBy === "name-asc") {
      sorted.sort((a, b) => a.name.localeCompare(b.name))
    }

    return sorted
  }, [services, serviceSearch, selectedCategory, priceFilter, sortBy])

  const visibleServices = useMemo(() => {
    if (showAllServices) return filteredServices
    return filteredServices.slice(0, 12)
  }, [filteredServices, showAllServices])

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData(prev => ({
      ...prev,
      [e.target.name]: e.target.value
    }))
  }

  const handleAddToCart = async (serviceId: string) => {
    if (!isLoggedIn) {
      router.push('/auth/signin')
      return
    }

    setCartNotice(null)
    setAddingItemByService(prev => ({ ...prev, [serviceId]: true }))

    try {
      const response = await fetch('/api/customer/cart/items', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          serviceId,
          quantity: 1
        })
      })

      if (response.status === 401) {
        router.push('/auth/signin')
        return
      }

      const data = await response.json()
      if (!response.ok) {
        setCartNotice(data.error || 'Failed to add item to cart')
        return
      }

      setCartNotice('Added to cart')
    } catch (error) {
      console.error('Error adding to cart:', error)
      setCartNotice('Failed to add item to cart')
    } finally {
      setAddingItemByService(prev => ({ ...prev, [serviceId]: false }))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!isLoggedIn) {
      // This shouldn't happen since we check auth, but just in case
      router.push('/auth/signin')
      return
    }

    if (selectedServices.length === 0) {
      alert("Please select at least one service")
      return
    }

    // Here you would normally submit to an API
    // For now, show success message and redirect to customer dashboard
    alert("Booking submitted successfully! You will receive a confirmation email shortly.")
    router.push('/customer/dashboard')
  }

  const textareaClass =
    "block w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-navy placeholder:text-slate-400 " +
    "focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"

  const selectedList = services.filter((s) => selectedServices.includes(s.id))

  const bookingForm = (
    <div ref={pageRef} className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="js-book-head mx-auto mb-10 max-w-3xl text-center">
        <h1 className="text-3xl font-bold tracking-tight text-navy sm:text-4xl">Book Your Service</h1>
        <p className="mt-3 text-lg text-slate-600">
          {isLoggedIn
            ? `Welcome back, ${userInfo.name}! Select your services and schedule a convenient pickup time`
            : "Select your services and schedule a convenient pickup time"}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-sm">
          {isLoggedIn ? (
            <Link href="/customer/cart" className="inline-flex items-center gap-1.5 font-semibold text-primary hover:text-primary-hover">
              <ShoppingCart className="h-4 w-4" aria-hidden /> View Cart
            </Link>
          ) : (
            <span className="text-slate-500">Browse freely. Sign in at checkout to place order.</span>
          )}
          <span className="text-slate-300" aria-hidden>&bull;</span>
          <span className="text-slate-700">
            Selected: <strong>{selectedServices.length}</strong>
          </span>
          <span className="text-slate-300" aria-hidden>&bull;</span>
          <a href="tel:+919888477748" className="inline-flex items-center gap-1.5 text-slate-700 hover:text-primary">
            <Phone className="h-4 w-4" aria-hidden /> +91 98884 77748
          </a>
        </div>
        {cartNotice && (
          <p
            role="status"
            className={cn("mt-2 text-sm", cartNotice === "Added to cart" ? "text-accent" : "text-danger")}
          >
            {cartNotice}
          </p>
        )}
      </div>

      <form onSubmit={handleSubmit}>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
          <div className="space-y-6">
            {/* Service Selection */}
            <Card>
              <h2 className="mb-4 text-xl font-semibold text-navy">Select Services</h2>
              <div className="mb-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    type="text"
                    aria-label="Search services"
                    leftIcon={<Search className="h-4 w-4" aria-hidden />}
                    placeholder="Search services by name, category, or keyword"
                    value={serviceSearch}
                    onChange={(e) => {
                      setServiceSearch(e.target.value)
                      setShowAllServices(false)
                    }}
                  />
                  <Select
                    aria-label="Category"
                    value={selectedCategory}
                    onChange={(e) => {
                      setSelectedCategory(e.target.value)
                      setShowAllServices(false)
                    }}
                  >
                    {categories.map((category) => (
                      <option key={category} value={category}>
                        {category === "all" ? "All Categories" : category}
                      </option>
                    ))}
                  </Select>
                  <Select
                    aria-label="Price filter"
                    value={priceFilter}
                    onChange={(e) => {
                      setPriceFilter(e.target.value as typeof priceFilter)
                      setShowAllServices(false)
                    }}
                  >
                    <option value="all">Any Price</option>
                    <option value="under-100">Under INR 100</option>
                    <option value="under-250">Under INR 250</option>
                    <option value="under-500">Under INR 500</option>
                    <option value="above-500">Above INR 500</option>
                  </Select>
                  <Select
                    aria-label="Sort services"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  >
                    <option value="relevance">Sort: Relevance</option>
                    <option value="price-asc">Price: Low to High</option>
                    <option value="price-desc">Price: High to Low</option>
                    <option value="name-asc">Name: A to Z</option>
                  </Select>
                </div>
                <p className="text-sm text-slate-500" aria-live="polite">
                  Showing {visibleServices.length} of {filteredServices.length} matching services
                  {filteredServices.length !== services.length ? ` (from ${services.length} total)` : ""}
                </p>
              </div>

              {servicesLoading ? (
                <div className="grid gap-3 sm:grid-cols-2" aria-busy="true">
                  {Array.from({ length: 6 }).map((_, index) => (
                    <div key={index} className="flex animate-pulse items-center gap-3 rounded-xl border border-border bg-slate-50 p-4">
                      <div className="h-12 w-12 shrink-0 rounded-xl bg-slate-200" />
                      <div className="flex-1 space-y-2">
                        <div className="h-4 w-2/3 rounded bg-slate-200" />
                        <div className="h-3 w-1/2 rounded bg-slate-200" />
                        <div className="h-3 w-4/5 rounded bg-slate-200" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : servicesError ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-8 text-center" role="alert">
                  <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-danger" aria-hidden />
                  <p className="mb-4 text-danger">{servicesError}</p>
                  <Button variant="danger" onClick={() => window.location.reload()}>
                    Retry
                  </Button>
                </div>
              ) : services.length === 0 ? (
                <EmptyState
                  title="No services are available right now."
                  description="Please try again later or contact support."
                />
              ) : filteredServices.length === 0 ? (
                <EmptyState
                  title="No services match these filters."
                  action={
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setServiceSearch("")
                        setSelectedCategory("all")
                        setPriceFilter("all")
                        setSortBy("relevance")
                        setShowAllServices(false)
                      }}
                    >
                      Clear filters
                    </Button>
                  }
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {visibleServices.map((service) => {
                    const isSelected = selectedServices.includes(service.id)
                    return (
                      <div
                        key={service.id}
                        onClick={() => handleServiceToggle(service.id)}
                        className={cn(
                          "flex cursor-pointer flex-col gap-2 rounded-xl border p-4 transition-colors",
                          isSelected ? "border-primary bg-sky-50 ring-1 ring-primary" : "border-border bg-surface hover:border-slate-300"
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="text-base font-semibold text-navy">{service.name}</h3>
                          <span className="shrink-0 text-sm font-semibold text-accent">
                            {service.price || `From INR ${getNumericPrice(service)}`}
                          </span>
                        </div>
                        {service.description && <p className="text-sm text-slate-600">{service.description}</p>}
                        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                          <Button
                            size="sm"
                            variant="secondary"
                            aria-pressed={isSelected}
                            onClick={(e) => {
                              e.stopPropagation()
                              handleServiceToggle(service.id)
                            }}
                            leftIcon={isSelected ? <Check className="h-4 w-4" aria-hidden /> : undefined}
                          >
                            {isSelected ? "Selected" : "Select"}
                          </Button>
                          <Button
                            size="sm"
                            disabled={addingItemByService[service.id]}
                            onClick={(e) => {
                              e.stopPropagation()
                              handleAddToCart(service.id)
                            }}
                          >
                            {!isLoggedIn ? "Sign in to add" : addingItemByService[service.id] ? "Adding..." : "Add to cart"}
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {!servicesLoading && filteredServices.length > 12 && (
                <div className="mt-4 text-center">
                  <Button variant="secondary" onClick={() => setShowAllServices((prev) => !prev)}>
                    {showAllServices ? "Show fewer services" : `Show all ${filteredServices.length} services`}
                  </Button>
                </div>
              )}
            </Card>

            {/* Pickup Information */}
            <Card>
              <h2 className="mb-4 text-xl font-semibold text-navy">Pickup Information</h2>
              <div className="grid gap-4">
                <Input
                  type="text"
                  label="Pickup Address *"
                  name="pickupAddress"
                  value={formData.pickupAddress}
                  onChange={handleInputChange}
                  placeholder="Enter your pickup address"
                  required
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    type="date"
                    label="Pickup Date *"
                    name="pickupDate"
                    value={formData.pickupDate}
                    onChange={handleInputChange}
                    required
                  />
                  <Select
                    label="Pickup Time *"
                    name="pickupTime"
                    value={formData.pickupTime}
                    onChange={(e) => handleInputChange(e as any)}
                    required
                  >
                    <option value="">Select time</option>
                    <option value="08:00">8:00 AM</option>
                    <option value="09:00">9:00 AM</option>
                    <option value="10:00">10:00 AM</option>
                    <option value="11:00">11:00 AM</option>
                    <option value="12:00">12:00 PM</option>
                    <option value="13:00">1:00 PM</option>
                    <option value="14:00">2:00 PM</option>
                    <option value="15:00">3:00 PM</option>
                    <option value="16:00">4:00 PM</option>
                    <option value="17:00">5:00 PM</option>
                  </Select>
                </div>
              </div>
            </Card>

            {/* Delivery Information */}
            <Card>
              <h2 className="mb-4 text-xl font-semibold text-navy">Delivery Information</h2>
              <Input
                type="text"
                label="Delivery Address"
                name="deliveryAddress"
                value={formData.deliveryAddress}
                onChange={handleInputChange}
                placeholder="Same as pickup address or enter different address"
                hint="Leave blank to use the same address as pickup"
              />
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
                value={formData.specialInstructions}
                onChange={handleInputChange}
                placeholder="Any special care instructions, stain details, or other notes..."
                rows={4}
                className={cn(textareaClass, "resize-y")}
              />
            </Card>
          </div>

          {/* Summary */}
          <aside className="lg:sticky lg:top-24">
            <Card>
              <h2 className="mb-3 text-xl font-semibold text-navy">Booking Summary</h2>
              {selectedList.length === 0 ? (
                <p className="text-sm text-slate-500">No services selected yet.</p>
              ) : (
                <ul className="mb-3 divide-y divide-border text-sm">
                  {selectedList.map((service) => (
                    <li key={service.id} className="flex items-start justify-between gap-3 py-2">
                      <span className="text-navy">{service.name}</span>
                      <span className="shrink-0 text-slate-600">
                        {service.price || `From INR ${getNumericPrice(service)}`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mb-4 flex items-center justify-between text-sm">
                <span className="text-slate-600">Services selected</span>
                <Badge tone="primary">{selectedServices.length}</Badge>
              </div>

              {isLoggedIn ? (
                <div>
                  <Button type="submit" size="lg" className="w-full">
                    Book Now
                  </Button>
                  <p className="mt-3 text-center text-sm text-slate-500">
                    You will receive a confirmation email with tracking details
                  </p>
                </div>
              ) : (
                <div>
                  <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
                    <strong>Note:</strong> You need to sign in or create an account to complete your booking.
                  </div>
                  <div className="flex flex-wrap justify-center gap-3">
                    <Link href="/auth/signup" className={buttonStyles({ variant: "primary", size: "md" })}>
                      Sign Up to Book
                    </Link>
                    <Link href="/auth/signin" className={buttonStyles({ variant: "secondary", size: "md" })}>
                      Sign In
                    </Link>
                  </div>
                </div>
              )}
            </Card>
          </aside>
        </div>
      </form>
    </div>
  )

  // If user is logged in, wrap with CustomerDashboardLayout
  if (isLoggedIn) {
    return (
      <CustomerDashboardLayout 
        currentPage="book-service" 
        userEmail={userInfo.email} 
        userName={userInfo.name}
      >
        {bookingForm}
      </CustomerDashboardLayout>
    )
  }

  // If not logged in, show standalone page
  return (
    <div className="min-h-screen bg-background">
      {/* Header is provided globally via src/components/Header and included in layout.tsx */}
      {bookingForm}
    </div>
  )
}
