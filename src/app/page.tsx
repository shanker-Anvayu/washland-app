"use client"

import React from "react"
import NearbyStoreBanner from "@/components/NearbyStoreBanner"
import useNearestStore from "@/hooks/useNearestStore"
import PublicFooter from "@/components/PublicFooter"
import HeroSection from "@/components/home/HeroSection"
import PinnedProcess from "@/components/home/PinnedProcess"
import SpotlightBento from "@/components/home/SpotlightBento"
import WhyStack from "@/components/home/WhyStack"
import ServicesSection from "@/components/home/ServicesSection"
import { Plans, Faq, Commercial, CustomPlan } from "@/components/home/InfoSections"
import Testimonials from "@/components/home/Testimonials"
import FinalCta from "@/components/home/FinalCta"

export default function HomePage() {
  const { nearest } = useNearestStore(12)

  return (
    <div className="min-h-screen bg-white">
      {nearest ? (
        <div className="flow-root bg-[#060B14] pt-[6.5rem]">
          <NearbyStoreBanner store={nearest.store} distanceKm={nearest.distanceKm} />
        </div>
      ) : null}
      <HeroSection />
      <PinnedProcess />
      <SpotlightBento />

      <ServicesSection />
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
