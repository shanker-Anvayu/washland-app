"use client"

import React from 'react'
import Link from 'next/link'
import { MapPin } from 'lucide-react'

export type Store = {
  id: string
  name: string
  address: string
  city: string
  state: string
  pincode: string
  phone: string
  email: string
  lat: number | null
  lon: number | null
  hours: {
    weekday: string
    saturday: string
    sunday: string
  }
  services: string[]
}

export default function NearbyStoreBanner({ store, distanceKm }: { store: Store; distanceKm: number }) {
  return (
    <div className="mx-auto my-2 flex max-w-7xl flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm">
      <MapPin className="h-4 w-4 text-accent" aria-hidden />
      <span className="font-semibold text-navy">{store.name} nearby</span>
      <span className="text-slate-600">{store.city} • {distanceKm.toFixed(1)} km</span>
      <Link href="/locations" className="font-semibold text-primary hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-primary">View details</Link>
    </div>
  )
}
