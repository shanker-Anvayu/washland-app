"use client"

import { useRef } from "react"
import Link from "next/link"
import { Building2, Check, Dumbbell, Flower2, Gift, GraduationCap, Hotel, MessageCircle, Phone, Sparkles, Stethoscope, UtensilsCrossed, type LucideIcon } from "lucide-react"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { buttonStyles, cn } from "@/components/ui"
import FaqAccordion from "@/components/home/FaqAccordion"
import SectionHeader from "@/components/home/fx/SectionHeader"
import TiltCard from "@/components/home/fx/TiltCard"
import Magnetic from "@/components/home/fx/Magnetic"

const PHONE_DISPLAY = "+91 98884 77748"
const PHONE_TEL = "tel:+919888477748"
const WHATSAPP = "https://wa.me/919888477748"

/* ---------- Plans ---------- */
const plans = [
  {
    name: "Pay Per Service", tagline: "Perfect for occasional cleaning needs", price: "₹12,000", per: "/item", note: "",
    features: ["Professional dry cleaning", "Standard turnaround (2-3 days)", "Free pickup & delivery", "Basic stain treatment", "Online order tracking"],
    cta: "Get Started", href: "/book-service", popular: false,
  },
  {
    name: "Monthly Unlimited", tagline: "Best value for regular customers", price: "₹7,500", per: "/month", note: "Save up to 40% vs pay-per-item",
    features: ["Unlimited dry cleaning items", "Express service (24-48 hours)", "Free pickup & delivery", "Premium stain treatment", "Priority customer support", "Online order tracking", "Special occasion rush service"],
    cta: "Start Free Trial", href: "/auth/signup", popular: true,
  },
  {
    name: "Family Plan", tagline: "Perfect for households of 4+ people", price: "₹13,500", per: "/month", note: "Covers up to 6 family members",
    features: ["Unlimited items for 6 people", "Same-day express service", "Free pickup & delivery", "Premium stain treatment", "Dedicated family account manager", "Bulk order discounts", "Holiday & event rush service", "Garment care consultation"],
    cta: "Contact Sales", href: "/contact", popular: false,
  },
]

function PlanBody({ p }: { p: (typeof plans)[number] }) {
  return (
    <div className="flex h-full flex-col p-7 sm:p-8">
      {p.popular && (
        <span className="mb-4 inline-flex w-fit rounded-full bg-sky-600 px-3.5 py-1 font-mono text-[10px] font-semibold tracking-[0.2em] text-white">
          MOST POPULAR
        </span>
      )}
      <h3 className="text-2xl font-semibold tracking-tight text-[#0F172A]">{p.name}</h3>
      <p className="mt-1 text-sm text-slate-600">{p.tagline}</p>
      <p className="mt-6 flex items-baseline gap-1">
        <span className={cn("text-5xl font-black tabular-nums tracking-tight", p.popular ? "text-sky-700" : "text-[#0F172A]")}>{p.price}</span>
        <span className="text-slate-600">{p.per}</span>
      </p>
      {p.note && <p className="mt-1.5 text-sm font-medium text-emerald-700">{p.note}</p>}
      <ul className="my-7 flex-1 space-y-3">
        {p.features.map((f) => (
          <li key={f} className="flex items-start gap-3 text-sm text-slate-700">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700" aria-hidden>
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
            {f}
          </li>
        ))}
      </ul>
      <Magnetic block>
        <Link
          href={p.href}
          className={buttonStyles({
            variant: p.popular ? "primary" : "secondary",
            size: "lg",
            className: cn("w-full", p.popular && "shadow-[0_10px_30px_-8px_rgba(2,132,199,0.7)]"),
          })}
        >
          {p.cta}
        </Link>
      </Magnetic>
    </div>
  )
}

export function Plans() {
  const ref = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap.from(".plan-card", {
          y: 80,
          opacity: 0,
          rotationX: -20,
          scale: 0.95,
          transformPerspective: 1100,
          transformOrigin: "50% 100%",
          duration: 0.9,
          stagger: 0.14,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: { trigger: ".plan-grid", start: "top 85%", once: true },
        })
      })
      return () => mm.revert()
    },
    { scope: ref }
  )

  return (
    <section ref={ref} className="relative overflow-hidden bg-[#F4F8FC] py-20 text-[#0F172A] sm:py-28" id="plans" aria-labelledby="plans-heading">
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          id="plans-heading"
          tone="light"
          eyebrow="PLANS / SUBSCRIPTIONS"
          lines={["Choose", "Your Plan"]}
          sub="Flexible pricing options to suit your cleaning needs. Save more with our monthly subscriptions."
        />

        <div className="plan-grid mt-14 grid items-stretch gap-6 lg:grid-cols-3 lg:gap-8">
          {plans.map((p) =>
            p.popular ? (
              <div key={p.name} className="plan-card rounded-3xl ring-2 ring-sky-400 ring-offset-4 ring-offset-[#F4F8FC] shadow-[0_24px_60px_-20px_rgba(2,132,199,0.45)] lg:-my-5">
                <TiltCard as="div" tone="light" tilt={5} className="h-full">
                  <PlanBody p={p} />
                </TiltCard>
              </div>
            ) : (
              <div key={p.name} className="plan-card">
                <TiltCard as="div" tone="light" tilt={5} className="h-full">
                  <PlanBody p={p} />
                </TiltCard>
              </div>
            )
          )}
        </div>

        <div className="mt-14 rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
          <p className="text-slate-800"><strong>New customers:</strong> Get your first month 50% off any subscription plan!</p>
          <p className="mt-2 text-sm text-slate-600">All plans include free pickup & delivery within 12 km. No contracts, cancel anytime.</p>
          <Link href="/customer/referrals" className={buttonStyles({ variant: "secondary", size: "sm", className: "mt-5" })}>
            <Gift className="mr-1.5 h-4 w-4" aria-hidden />
            Refer & earn ₹100
          </Link>
        </div>
      </div>
    </section>
  )
}

/* ---------- FAQ ---------- */
const faqs = [
  { question: "How does Washland's laundry service work?", answer: "Simply schedule a pickup, and our team will collect, clean, and deliver your clothes back to you—fresh and neatly folded. You can book online, via WhatsApp, or by calling us directly." },
  { question: "What types of clothes and fabrics do you handle?", answer: "We handle all types of clothing including daily wear, ethnic wear, designer outfits, woollens, jackets, sarees, lehengas, and formal wear. Our expert team uses appropriate cleaning methods for each fabric type." },
  { question: "How long does the laundry process take?", answer: "Standard service takes 24-48 hours. We also offer express service (same-day/next-day) and emergency 3-hour service for urgent needs. Delivery timelines depend on your location and service type." },
  { question: "Are your detergents and cleaning methods safe for my clothes?", answer: "Yes, we use eco-friendly, fabric-safe detergents and advanced cleaning techniques. Our methods are gentle on fabrics while ensuring thorough cleaning and stain removal." },
  { question: "Do you offer doorstep pickup and delivery?", answer: "Absolutely! We provide free pickup and delivery within 12 km of our store locations. You can schedule pickup at your convenience, and we'll deliver your fresh, folded clothes right to your doorstep." },
  { question: "What if I have specific washing or ironing instructions?", answer: "Please let us know about any special care instructions when booking. Our team carefully follows all specific requirements to ensure your garments are handled exactly as requested." },
  { question: "How do I make a payment?", answer: "We accept multiple payment methods including UPI, credit/debit cards (via Razorpay), cash on delivery, and digital wallets. You can pay online when booking or upon delivery." },
]

export function Faq() {
  return (
    <section className="relative overflow-hidden bg-white py-20 text-[#0F172A] sm:py-28" aria-labelledby="faq-heading">
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          id="faq-heading"
          tone="light"
          eyebrow="FAQ"
          lines={["Frequently", "Asked Questions"]}
          sub="Everything you need to know about our laundry services"
        />
        <FaqAccordion items={faqs} />
        <div className="mt-12 text-center">
          <p className="text-slate-600">Still have questions? We&apos;re here to help!</p>
          <div className="mt-5 flex flex-wrap justify-center gap-x-4 gap-y-2">
            <Magnetic>
              <a href={PHONE_TEL} className={buttonStyles({ size: "lg" })}>
                <Phone className="mr-2 h-5 w-5" aria-hidden />
                Call {PHONE_DISPLAY}
              </a>
            </Magnetic>
            <Magnetic>
              <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className={buttonStyles({ variant: "secondary", size: "lg" })}>
                <MessageCircle className="mr-2 h-5 w-5" aria-hidden />
                WhatsApp Us
              </a>
            </Magnetic>
          </div>
        </div>
      </div>
    </section>
  )
}

/* ---------- Commercial ---------- */
const businesses: { name: string; icon: LucideIcon }[] = [
  { name: "Nail Salons & Beauty Parlors", icon: Sparkles },
  { name: "Nursing Homes & Clinics", icon: Stethoscope },
  { name: "Daycare Centers & Schools", icon: GraduationCap },
  { name: "Offices & Corporate Organizations", icon: Building2 },
  { name: "Salons & Spas", icon: Flower2 },
  { name: "Restaurants & Cafés", icon: UtensilsCrossed },
  { name: "Hotels & Guest Houses", icon: Hotel },
  { name: "Gyms & Fitness Studios", icon: Dumbbell },
]

export function Commercial() {
  const ref = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        // Fast wave across the grid
        gsap.from(".biz-tile", {
          y: 44,
          opacity: 0,
          scale: 0.92,
          rotationX: -18,
          transformPerspective: 900,
          transformOrigin: "50% 100%",
          duration: 0.6,
          stagger: { amount: 0.5, from: "start", grid: "auto" },
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: { trigger: ".biz-grid", start: "top 88%", once: true },
        })
      })
      return () => mm.revert()
    },
    { scope: ref }
  )

  return (
    <section ref={ref} className="relative overflow-hidden bg-white py-20 text-[#0F172A] sm:py-28" aria-labelledby="commercial-heading">
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          id="commercial-heading"
          tone="light"
          eyebrow="FOR BUSINESS"
          lines={["Commercial", "Laundry Service"]}
          sub="Professional laundry solutions for businesses. Bulk discounts, weekly schedules, and free pickup & delivery."
        />
        <ul className="biz-grid mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {businesses.map(({ name, icon: Icon }, i) => (
            <li key={name} className="biz-tile transition-[scale] duration-300 ease-out hover:z-10 hover:scale-[1.05] motion-reduce:transition-none">
              <TiltCard as="div" tone="light" tilt={5} className="group flex h-full min-h-44 flex-col justify-between p-5">
                <div className="flex items-start justify-between">
                  <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-sky-200 bg-sky-50 text-sky-600 transition-colors duration-300 group-hover:bg-sky-100" aria-hidden>
                    <Icon className="h-7 w-7" strokeWidth={1.7} />
                  </span>
                  <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 font-mono text-[10px] tabular-nums tracking-widest text-sky-700">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                </div>
                <div className="mt-6">
                  <h3 className="text-base font-semibold leading-snug text-[#0F172A]">{name}</h3>
                  <p className="mt-1.5 text-xs text-slate-600">Bulk Discounts • Weekly Schedules</p>
                </div>
              </TiltCard>
            </li>
          ))}
        </ul>
        <div className="mt-10 overflow-hidden rounded-3xl border border-sky-300/40 bg-gradient-to-br from-sky-500 to-blue-700 p-7 text-center shadow-[0_20px_50px_rgba(2,132,199,0.3)] sm:p-10">
          <h3 className="text-xl font-semibold text-white sm:text-2xl">Bulk Discounts • Weekly Schedules • Free Pickup & Delivery</h3>
          <p className="mx-auto mt-3 max-w-2xl text-sky-50">Perfect for businesses that need regular laundry services. Contact us for customized commercial packages.</p>
          <div className="mt-6 flex justify-center">
            <Magnetic>
              <Link href="/contact" className={buttonStyles({ variant: "light", size: "lg" })}>Get Commercial Quote</Link>
            </Magnetic>
          </div>
        </div>
      </div>
    </section>
  )
}

/* ---------- Custom plan ---------- */
const customCards = [
  { title: "Hotels & Hospitality", desc: "Daily linen and uniform services" },
  { title: "Corporate Offices", desc: "Bulk uniform and facility laundry" },
  { title: "Restaurants & Cafes", desc: "Table linens and staff uniforms" },
]

export function CustomPlan() {
  const ref = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap.from(".custom-card", {
          y: 60,
          opacity: 0,
          rotationX: -20,
          transformPerspective: 900,
          transformOrigin: "50% 100%",
          duration: 0.8,
          stagger: 0.13,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: { trigger: ".custom-grid", start: "top 88%", once: true },
        })
        gsap.from(".custom-cta", {
          y: 24,
          opacity: 0,
          duration: 0.7,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: { trigger: ".custom-cta", start: "top 92%", once: true },
        })
      })
      return () => mm.revert()
    },
    { scope: ref }
  )

  return (
    <section ref={ref} className="relative overflow-hidden bg-white py-20 text-[#0F172A] sm:py-28" aria-labelledby="custom-heading">
      <div className="relative mx-auto max-w-5xl px-4 text-center sm:px-6 lg:px-8">
        <SectionHeader
          id="custom-heading"
          tone="light"
          align="center"
          eyebrow="CUSTOM PLANS"
          lines={["Looking for a", "Custom Plan?"]}
          sub="Get a tailored quote for your business laundry needs. We offer customized solutions for hotels, restaurants, offices, and more."
          className="max-w-3xl [&_.sh-sub]:mx-auto"
        />
        <ul className="custom-grid mx-auto mt-12 grid max-w-3xl gap-4 sm:grid-cols-3">
          {customCards.map((c) => (
            <li key={c.title} className="custom-card">
              <TiltCard as="div" tone="light" tilt={5} className="h-full p-5 text-center">
                <h3 className="font-semibold text-[#0F172A]">{c.title}</h3>
                <p className="mt-1 text-sm text-slate-600">{c.desc}</p>
              </TiltCard>
            </li>
          ))}
        </ul>
        <div className="custom-cta mt-10 flex flex-wrap justify-center gap-x-4 gap-y-2">
          <Magnetic>
            <Link href="/contact" className={buttonStyles({ size: "lg" })}>Request a Quote</Link>
          </Magnetic>
          <Magnetic>
            <a href={PHONE_TEL} className={buttonStyles({ variant: "secondary", size: "lg" })}>Call {PHONE_DISPLAY}</a>
          </Magnetic>
        </div>
      </div>
    </section>
  )
}
