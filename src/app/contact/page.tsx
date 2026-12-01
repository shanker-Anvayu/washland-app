"use client"

import React, { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { ArrowRight, Clock, Mail, MapPin, MessageCircle, Phone, Send } from 'lucide-react'
import { gsap, useGSAP, MOTION_OK } from '@/lib/gsap'
import { Badge, Button, buttonStyles, Card, EmptyState, Input, Select } from '@/components/ui'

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

const textareaClass =
  'block w-full resize-y rounded-lg border border-border bg-surface px-3 py-2 text-sm text-navy placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30'

export default function ContactPage() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    subject: '',
    message: ''
  })
  const [stores, setStores] = useState<Store[]>([])
  const [storesLoading, setStoresLoading] = useState(true)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let mounted = true
    let timeoutId: NodeJS.Timeout

    const fetchStores = async () => {
      try {
        const response = await fetch('/api/public/stores')
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`)
        }
        const data = await response.json()

        if (!mounted) return

        if (Array.isArray(data)) {
          setStores(data)
        }
      } catch (error) {
        console.warn('Failed to fetch stores:', error)
        if (!mounted) return
        // Keep empty array on error
      } finally {
        if (!mounted) return
        setStoresLoading(false)
      }
    }

    // Add a small delay to prevent rapid API calls
    timeoutId = setTimeout(fetchStores, 100)

    return () => {
      mounted = false
      clearTimeout(timeoutId)
    }
  }, [])

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap.from("[data-anim='head']", { y: 16, opacity: 0, duration: 0.6, ease: 'power2.out', stagger: 0.08 })
        gsap.from("[data-anim='card']", { y: 24, opacity: 0, duration: 0.6, ease: 'power2.out', stagger: 0.1, delay: 0.15 })
      })
      return () => mm.revert()
    },
    { scope: containerRef }
  )

  useGSAP(
    () => {
      if (storesLoading || stores.length === 0) return
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap.from("[data-anim='store']", { y: 12, opacity: 0, duration: 0.5, ease: 'power2.out', stagger: 0.08 })
      })
      return () => mm.revert()
    },
    { scope: containerRef, dependencies: [storesLoading, stores.length] }
  )

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target
    setFormData(prev => ({
      ...prev,
      [name]: value
    }))
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    // Handle form submission here
    const mailtoLink = `mailto:info@washlandlaundry.in?subject=${encodeURIComponent(formData.subject)}&body=${encodeURIComponent(
      `Name: ${formData.name}\nEmail: ${formData.email}\nPhone: ${formData.phone}\n\nMessage:\n${formData.message}`
    )}`
    window.location.href = mailtoLink
  }

  return (
    <div ref={containerRef} className="min-h-screen bg-background">
      {/* Hero Section */}
      <section className="bg-gradient-to-br from-primary-hover to-primary px-4 pb-14 pt-10 text-center text-white sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <h1 data-anim="head" className="text-4xl font-extrabold tracking-tight sm:text-5xl">
            Contact Us
          </h1>
          <p data-anim="head" className="mx-auto mt-4 max-w-2xl text-lg text-white/90 sm:text-xl">
            Get in touch with us for any questions, support, or to learn more about our laundry services. We&apos;re here to help make your life easier.
          </p>
        </div>
      </section>

      {/* Contact Information Cards */}
      <section className="px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        <div className="mx-auto max-w-7xl">
          <div className="mb-12 grid gap-6 md:grid-cols-3">
            {/* Phone Contact */}
            <Card data-anim="card" padding="lg" className="text-center">
              <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-white" aria-hidden>
                <Phone className="h-6 w-6" />
              </span>
              <h3 className="text-xl font-bold text-navy">Call Us</h3>
              <p className="mb-3 mt-2 text-sm text-slate-600">Speak directly with our customer service team</p>
              <a
                href="tel:+919888477748"
                className="rounded text-lg font-semibold text-primary hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-primary"
              >
                +91 98884 77748
              </a>
            </Card>

            {/* WhatsApp Contact */}
            <Card data-anim="card" padding="lg" className="text-center">
              <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-white" aria-hidden>
                <MessageCircle className="h-6 w-6" />
              </span>
              <h3 className="text-xl font-bold text-navy">WhatsApp</h3>
              <p className="mb-3 mt-2 text-sm text-slate-600">Quick responses and instant support</p>
              <a
                href="https://api.whatsapp.com/send/?phone=919888477748&text&type=phone_number&app_absent=0"
                target="_blank"
                rel="noopener noreferrer"
                className={buttonStyles({ variant: 'secondary' })}
              >
                Message on WhatsApp
              </a>
            </Card>

            {/* Email Contact */}
            <Card data-anim="card" padding="lg" className="text-center">
              <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-navy text-white" aria-hidden>
                <Mail className="h-6 w-6" />
              </span>
              <h3 className="text-xl font-bold text-navy">Email Us</h3>
              <p className="mb-3 mt-2 text-sm text-slate-600">Send us detailed inquiries or feedback</p>
              <a
                href="mailto:info@washlandlaundry.in"
                className="break-all rounded text-lg font-semibold text-primary hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-primary"
              >
                info@washlandlaundry.in
              </a>
            </Card>
          </div>

          {/* Contact Form and Store Locations */}
          <div className="grid gap-8 lg:grid-cols-2">
            {/* Contact Form */}
            <Card data-anim="card" padding="lg">
              <h2 className="mb-6 text-2xl font-bold text-navy">Send us a Message</h2>
              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    label="Full Name *"
                    type="text"
                    id="name"
                    name="name"
                    required
                    value={formData.name}
                    onChange={handleInputChange}
                  />
                  <Input
                    label="Email *"
                    type="email"
                    id="email"
                    name="email"
                    required
                    value={formData.email}
                    onChange={handleInputChange}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    label="Phone Number"
                    type="tel"
                    id="phone"
                    name="phone"
                    value={formData.phone}
                    onChange={handleInputChange}
                  />
                  <Select
                    label="Subject *"
                    id="subject"
                    name="subject"
                    required
                    value={formData.subject}
                    onChange={handleInputChange}
                  >
                    <option value="">Select a subject</option>
                    <option value="General Inquiry">General Inquiry</option>
                    <option value="Service Request">Service Request</option>
                    <option value="Franchise Inquiry">Franchise Inquiry</option>
                    <option value="Complaint">Complaint</option>
                    <option value="Feedback">Feedback</option>
                    <option value="Partnership">Partnership</option>
                  </Select>
                </div>

                <div>
                  <label htmlFor="message" className="mb-1.5 block text-sm font-medium text-navy">
                    Message *
                  </label>
                  <textarea
                    id="message"
                    name="message"
                    required
                    rows={5}
                    value={formData.message}
                    onChange={handleInputChange}
                    className={textareaClass}
                    placeholder="Please describe your inquiry in detail..."
                  />
                </div>

                <Button type="submit" size="lg" leftIcon={<Send className="h-4 w-4" />} className="self-start">
                  Send Message
                </Button>
              </form>
            </Card>

            {/* Store Locations */}
            <Card data-anim="card" padding="lg">
              <h2 className="mb-6 text-2xl font-bold text-navy">Our Locations</h2>

              {storesLoading ? (
                <div className="py-8 text-center text-slate-500" role="status" aria-live="polite">
                  Loading store locations...
                </div>
              ) : stores.length === 0 ? (
                <EmptyState
                  icon={<MapPin className="h-6 w-6" />}
                  title="No stores available at the moment."
                />
              ) : (
                <>
                  <div className="divide-y divide-border">
                    {stores.map((store) => (
                      <div key={store.id} data-anim="store" className="py-4 first:pt-0 last:pb-0">
                        <h3 className="text-lg font-semibold text-navy">{store.name}</h3>
                        <p className="mt-1 flex items-start gap-2 text-sm text-slate-600">
                          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                          <span>
                            {store.address}
                            <br />
                            {store.city}, {store.state} {store.pincode}
                          </span>
                        </p>
                        <p className="mt-2 text-sm text-slate-600">
                          <strong className="font-semibold text-navy">Phone:</strong> {store.phone}
                          <br />
                          <strong className="font-semibold text-navy">Email:</strong>{' '}
                          <span className="break-all">{store.email}</span>
                        </p>
                      </div>
                    ))}
                  </div>

                  <Link
                    href="/locations"
                    className="mt-6 inline-flex items-center gap-2 rounded font-semibold text-primary hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    View All Locations <ArrowRight className="h-4 w-4" aria-hidden />
                  </Link>
                </>
              )}
            </Card>
          </div>
        </div>
      </section>

      {/* Business Hours */}
      <section className="bg-surface px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        <div className="mx-auto max-w-7xl text-center">
          <h2 className="mb-8 flex items-center justify-center gap-3 text-3xl font-bold text-navy">
            <Clock className="h-7 w-7 text-primary" aria-hidden />
            Business Hours
          </h2>
          <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-3">
            {[
              { title: 'Weekdays', day: 'Monday - Friday', time: '7:00 AM - 8:00 PM' },
              { title: 'Saturday', day: 'Saturday', time: '8:00 AM - 6:00 PM' },
              { title: 'Sunday', day: 'Sunday', time: '9:00 AM - 5:00 PM' },
            ].map((h) => (
              <div key={h.title} className="rounded-xl bg-background p-6">
                <Badge tone="primary" className="mb-3">{h.title}</Badge>
                <p className="text-lg text-slate-600">
                  {h.day}
                  <br />
                  {h.time}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
