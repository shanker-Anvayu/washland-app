"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { AlertTriangle, Clock, Loader2, Mail, MapPin, Phone, Store as StoreIcon } from "lucide-react"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { Badge, Button, buttonStyles, Card, EmptyState } from "@/components/ui"

interface Store {
  id: string
  name: string
  address: string
  city: string
  state: string
  pincode: string
  phone: string
  email: string
  hours: {
    weekday: string
    saturday: string
    sunday: string
  }
  services: string[]
}

export default function LocationsPage() {
  const [stores, setStores] = useState<Store[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const fetchStores = async () => {
      try {
        const response = await fetch('/api/public/stores')
        if (!response.ok) {
          throw new Error('Failed to fetch stores')
        }
        const data = await response.json()
        setStores(data)
      } catch (err: any) {
        console.error('Error fetching stores:', err)
        setError(err.message || 'Failed to load stores')
      } finally {
        setLoading(false)
      }
    }

    fetchStores()
  }, [])

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap.from("[data-anim='head']", { y: 16, opacity: 0, duration: 0.6, ease: "power2.out", stagger: 0.08 })
        if (!loading) {
          gsap.from("[data-anim='card']", { y: 24, opacity: 0, duration: 0.6, ease: "power2.out", stagger: 0.1, delay: 0.1 })
        }
      })
      return () => mm.revert()
    },
    { scope: containerRef, dependencies: [loading, error, stores.length] }
  )

  return (
    <div ref={containerRef} className="min-h-screen bg-background">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <h1 data-anim="head" className="text-3xl font-bold tracking-tight text-navy sm:text-4xl">
            Our Locations
          </h1>
          <p data-anim="head" className="mt-3 text-base text-slate-600 sm:text-lg">
            Find a Washland location near you. We offer pickup and delivery services for your convenience.
          </p>
        </div>

        {loading ? (
          <div className="flex min-h-64 flex-col items-center justify-center text-center" role="status" aria-live="polite">
            <Loader2 className="mb-3 h-10 w-10 animate-spin text-primary" aria-hidden />
            <p className="text-slate-500">Loading store locations...</p>
          </div>
        ) : error ? (
          <EmptyState
            className="mx-auto max-w-lg"
            icon={<AlertTriangle className="h-6 w-6 text-danger" />}
            title="Unable to Load Locations"
            description={error}
            action={<Button onClick={() => window.location.reload()}>Try Again</Button>}
          />
        ) : stores.length === 0 ? (
          <EmptyState
            icon={<StoreIcon className="h-6 w-6" />}
            title="No Stores Available"
            description="We're currently setting up our store locations. Please check back soon!"
          />
        ) : (
          <div className="mb-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {stores.map((store) => (
              <Card key={store.id} data-anim="card" padding="lg" className="flex flex-col">
                <h3 className="text-xl font-semibold text-primary">{store.name}</h3>
                <div className="mt-2 flex items-start gap-2 text-sm text-slate-600">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                  <div>
                    <p>{store.address}</p>
                    <p>
                      {store.city}, {store.state} {store.pincode}
                    </p>
                  </div>
                </div>

                <div className="mt-5 grid gap-5">
                  <div>
                    <h4 className="mb-2 text-sm font-semibold text-navy">Contact Information</h4>
                    <div className="space-y-1 text-sm text-slate-600">
                      <div className="flex items-center gap-2">
                        <Phone className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                        <a
                          href={`tel:${store.phone}`}
                          className="rounded hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
                        >
                          {store.phone}
                        </a>
                      </div>
                      <div className="flex items-center gap-2">
                        <Mail className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                        <span className="break-all">{store.email}</span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-navy">
                      <Clock className="h-4 w-4 text-slate-400" aria-hidden />
                      Hours of Operation
                    </h4>
                    <div className="space-y-0.5 text-sm text-slate-600">
                      <div>Monday - Friday: {store.hours.weekday}</div>
                      <div>Saturday: {store.hours.saturday}</div>
                      <div>Sunday: {store.hours.sunday}</div>
                    </div>
                  </div>

                  <div>
                    <h4 className="mb-2 text-sm font-semibold text-navy">Services Available</h4>
                    <div className="flex flex-wrap gap-2">
                      {store.services.map((service, index) => (
                        <Badge key={index} tone="primary">
                          {service}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex gap-2 pt-1 sm:mt-auto sm:pt-6">
                  <Link href="/book-service" className={buttonStyles({ size: "sm", className: "flex-1" })}>
                    Book Service
                  </Link>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="flex-1"
                    onClick={() => window.open(`tel:${store.phone}`, '_self')}
                  >
                    Call
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}

        {!loading && !error && (
          <>
            {/* Service Area Info */}
            <Card data-anim="card" padding="lg" className="mb-10 text-center">
              <h2 className="text-2xl font-semibold text-navy">Pickup &amp; Delivery Service Area</h2>
              <p className="mx-auto mt-3 max-w-2xl text-slate-600">
                We offer convenient pickup and delivery services within a 12 km radius of each location.
                Same-day and next-day service available for most items.
              </p>
              <div className="mx-auto mt-6 grid max-w-3xl gap-4 sm:grid-cols-3">
                {[
                  { title: "Same Day", text: "Drop off by 10 AM, ready by 6 PM" },
                  { title: "Next Day", text: "Drop off by 6 PM, ready next day" },
                  { title: "Express", text: "3-hour service available" },
                ].map((item) => (
                  <div key={item.title} className="rounded-lg bg-sky-50 p-4">
                    <h3 className="text-lg font-medium text-primary">{item.title}</h3>
                    <p className="mt-1 text-sm text-slate-600">{item.text}</p>
                  </div>
                ))}
              </div>
            </Card>

            {/* Call to Action */}
            <div data-anim="card" className="text-center">
              <h2 className="mb-4 text-2xl font-semibold text-navy">Ready to Get Started?</h2>
              <div className="flex flex-wrap justify-center gap-3">
                <Link href="/book-service" className={buttonStyles({ size: "lg" })}>
                  Book Service Now
                </Link>
                <Link href="/auth/signup" className={buttonStyles({ variant: "secondary", size: "lg" })}>
                  Create Account
                </Link>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
