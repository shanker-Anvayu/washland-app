"use client"

import React, { useEffect, useState } from "react"
import NearbyStoreBanner from "@/components/NearbyStoreBanner"
import useNearestStore from "@/hooks/useNearestStore"
import PublicFooter from "@/components/PublicFooter"
import { defaultPricing } from "@/lib/defaults"
import HeroSection from "@/components/home/HeroSection"
import PinnedProcess from "@/components/home/PinnedProcess"
import SpotlightBento from "@/components/home/SpotlightBento"
import WhyStack from "@/components/home/WhyStack"
import ServicesSection, { type PricingItem } from "@/components/home/ServicesSection"
import { Plans, Faq, Commercial, CustomPlan } from "@/components/home/InfoSections"
import Testimonials from "@/components/home/Testimonials"
import FinalCta from "@/components/home/FinalCta"

export default function HomePage() {
  const { nearest } = useNearestStore(12)
  const [pricing, setPricing] = useState<PricingItem[] | null>(null)
  const [pricingLoading, setPricingLoading] = useState(true)

  useEffect(() => {
    let mounted = true
    fetch("/api/pricing?limit=6")
      .then((r) => r.json())
      .then((j) => {
        if (!mounted) return
        // If API returns an empty array (or malformed), use defaultPricing as a resilient fallback
        const data = Array.isArray(j?.data) && j.data.length > 0 ? j.data : defaultPricing.slice(0, 6)
        setPricing(data)
      })
      .catch(() => {
        if (!mounted) return
        setPricing(null)
      })
      .finally(() => {
        if (!mounted) return
        setPricingLoading(false)
      })

    return () => {
      mounted = false
    }
  }, [])

  return (
    <div className="min-h-screen bg-white">
      {nearest ? (
        <div className="bg-[#060B14] pt-[4.5rem]">
          <NearbyStoreBanner store={nearest.store} distanceKm={nearest.distanceKm} />
        </div>
      ) : null}
      <HeroSection />
      <PinnedProcess />
      <SpotlightBento />

      <ServicesSection items={pricing ?? defaultPricing.slice(0, 6)} loading={pricingLoading} />
      <WhyStack />
      <Plans />
      <Faq />
      <Testimonials />
      <Commercial />
      <FinalCta />
      <CustomPlan />
      <PublicFooter />
    </div>
  )
}
