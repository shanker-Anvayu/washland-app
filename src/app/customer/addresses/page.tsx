"use client"

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from '@/components/ToastProvider'
import CustomerDashboardLayout from '@/components/CustomerDashboardLayout'
import { Badge, Button, Card, EmptyState, Input, Modal, Select, cn } from '@/components/ui'
import { gsap, useGSAP, MOTION_OK } from '@/lib/gsap'
import { Loader2, MapPin, Pencil, Plus, Star, Trash2 } from 'lucide-react'

interface Address {
  id: string
  type: 'HOME' | 'WORK' | 'OTHER'
  address: string
  landmark?: string
  city: string
  state: string
  pincode: string
  isDefault: boolean
  createdAt: string
}

export default function CustomerAddressesPage() {
  const router = useRouter()
  const toast = useToast()
  const rootRef = useRef<HTMLDivElement>(null)
  const [addresses, setAddresses] = useState<Address[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [userEmail, setUserEmail] = useState('')
  const [userName, setUserName] = useState('')
  const [showAddForm, setShowAddForm] = useState(false)
  const [editingAddress, setEditingAddress] = useState<Address | null>(null)

  // Form fields
  const [type, setType] = useState<'HOME' | 'WORK' | 'OTHER'>('HOME')
  const [address, setAddress] = useState('')
  const [landmark, setLandmark] = useState('')
  const [city, setCity] = useState('')
  const [state, setState] = useState('')
  const [pincode, setPincode] = useState('')
  const [isDefault, setIsDefault] = useState(false)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap.from('[data-anim="addr"]', { y: 16, opacity: 0, duration: 0.45, stagger: 0.08, ease: 'power2.out', clearProps: 'all' })
      })
      return () => mm.revert()
    },
    { scope: rootRef, dependencies: [loading, addresses.length] }
  )

  useEffect(() => {
    const email = localStorage.getItem('userEmail') || ''
    const name = localStorage.getItem('userName') || 'Customer'
    setUserEmail(email)
    setUserName(name)

    fetchAddresses()
  }, [])

  const fetchAddresses = async () => {
    try {
      const userId = localStorage.getItem('userId')
      const userRole = localStorage.getItem('userRole')
      const userEmail = localStorage.getItem('userEmail')

      if (!userId || userRole !== 'CUSTOMER') {
        router.push('/auth/signin')
        return
      }

      const response = await fetch('/api/customer/addresses', {
        headers: {
        }
      })

      if (response.ok) {
        const data = await response.json()
        setAddresses(data.addresses)
      } else {
        toast.error('Error', 'Failed to fetch addresses')
      }
    } catch (error) {
      console.error('Error fetching addresses:', error)
      toast.error('Error', 'Failed to fetch addresses')
    } finally {
      setLoading(false)
    }
  }

  const resetForm = () => {
    setType('HOME')
    setAddress('')
    setLandmark('')
    setCity('')
    setState('')
    setPincode('')
    setIsDefault(false)
    setEditingAddress(null)
    setShowAddForm(false)
  }

  const handleEdit = (addr: Address) => {
    setEditingAddress(addr)
    setType(addr.type)
    setAddress(addr.address)
    setLandmark(addr.landmark || '')
    setCity(addr.city)
    setState(addr.state)
    setPincode(addr.pincode)
    setIsDefault(addr.isDefault)
    setShowAddForm(true)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)

    try {
      const userId = localStorage.getItem('userId')
      const userRole = localStorage.getItem('userRole')
      const userEmail = localStorage.getItem('userEmail')

      const payload = {
        type,
        address: address.trim(),
        landmark: landmark.trim() || undefined,
        city: city.trim(),
        state: state.trim(),
        pincode: pincode.trim(),
        isDefault
      }

      const url = editingAddress
        ? `/api/customer/addresses/${editingAddress.id}`
        : '/api/customer/addresses'

      const method = editingAddress ? 'PUT' : 'POST'

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload)
      })

      if (response.ok) {
        const data = await response.json()
        toast.success('Success', editingAddress ? 'Address updated successfully' : 'Address added successfully')
        resetForm()
        fetchAddresses()
      } else {
        const errorData = await response.json()
        toast.error('Error', errorData.error || 'Failed to save address')
      }
    } catch (error) {
      console.error('Error saving address:', error)
      toast.error('Error', 'Failed to save address')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (addressId: string) => {
    if (!confirm('Are you sure you want to delete this address?')) {
      return
    }

    try {
      const userId = localStorage.getItem('userId')
      const userRole = localStorage.getItem('userRole')
      const userEmail = localStorage.getItem('userEmail')

      const response = await fetch(`/api/customer/addresses/${addressId}`, {
        method: 'DELETE',
        headers: {
        }
      })

      if (response.ok) {
        toast.success('Success', 'Address deleted successfully')
        fetchAddresses()
      } else {
        const errorData = await response.json()
        toast.error('Error', errorData.error || 'Failed to delete address')
      }
    } catch (error) {
      console.error('Error deleting address:', error)
      toast.error('Error', 'Failed to delete address')
    }
  }

  const setAsDefault = async (addressId: string) => {
    try {
      const userId = localStorage.getItem('userId')
      const userRole = localStorage.getItem('userRole')
      const userEmail = localStorage.getItem('userEmail')

      const response = await fetch(`/api/customer/addresses/${addressId}/set-default`, {
        method: 'PUT',
        headers: {
        }
      })

      if (response.ok) {
        toast.success('Success', 'Default address updated')
        fetchAddresses()
      } else {
        const errorData = await response.json()
        toast.error('Error', errorData.error || 'Failed to set default address')
      }
    } catch (error) {
      console.error('Error setting default address:', error)
      toast.error('Error', 'Failed to set default address')
    }
  }

  const typeTone = (t: Address['type']) => (t === 'HOME' ? 'success' : t === 'WORK' ? 'warning' : 'primary')

  if (loading) {
    return (
      <CustomerDashboardLayout currentPage="addresses" userEmail={userEmail} userName={userName}>
        <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-500" role="status">
          <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden />
          <p className="text-sm">Loading addresses...</p>
        </div>
      </CustomerDashboardLayout>
    )
  }

  return (
    <CustomerDashboardLayout currentPage="addresses" userEmail={userEmail} userName={userName}>
      <div ref={rootRef} className="mx-auto max-w-3xl">
        <div data-anim="addr" className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-navy">My Addresses</h1>
            <p className="text-sm text-slate-500">Manage your delivery addresses</p>
          </div>
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setShowAddForm(true)}>
            Add Address
          </Button>
        </div>

        <Modal
          open={showAddForm}
          onClose={resetForm}
          title={editingAddress ? 'Edit Address' : 'Add New Address'}
          footer={
            <>
              <Button variant="secondary" onClick={resetForm}>Cancel</Button>
              <Button type="submit" form="address-form" loading={saving}>
                {saving ? 'Saving...' : (editingAddress ? 'Update Address' : 'Add Address')}
              </Button>
            </>
          }
        >
          <form id="address-form" onSubmit={handleSubmit} className="space-y-4">
            <Select
              label="Address Type *"
              value={type}
              onChange={(e) => setType(e.target.value as 'HOME' | 'WORK' | 'OTHER')}
              required
            >
              <option value="HOME">Home</option>
              <option value="WORK">Work</option>
              <option value="OTHER">Other</option>
            </Select>

            <div>
              <label htmlFor="addr-full" className="mb-1.5 block text-sm font-medium text-navy">Full Address *</label>
              <textarea
                id="addr-full"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
                rows={3}
                placeholder="House/Flat number, Building name, Street, Area"
                className="block w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-navy placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>

            <Input
              label="Landmark"
              type="text"
              value={landmark}
              onChange={(e) => setLandmark(e.target.value)}
              placeholder="Near metro station, hospital, etc."
            />

            <div className="grid gap-4 sm:grid-cols-3">
              <Input label="City *" type="text" value={city} onChange={(e) => setCity(e.target.value)} required />
              <Input label="State *" type="text" value={state} onChange={(e) => setState(e.target.value)} required />
              <Input
                label="Pincode *"
                type="text"
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                required
                pattern="[0-9]{6}"
                placeholder="600001"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-sm text-navy">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="h-4 w-4 rounded border-border accent-primary"
              />
              Set as default address
            </label>
          </form>
        </Modal>

        {addresses.length === 0 ? (
          <div data-anim="addr">
            <EmptyState
              icon={<MapPin className="h-6 w-6" />}
              title="No addresses added"
              description="Add your first delivery address to get started"
              action={<Button onClick={() => setShowAddForm(true)}>Add Address</Button>}
            />
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {addresses.map((addr) => (
              <Card
                key={addr.id}
                data-anim="addr"
                className={cn('flex flex-col', addr.isDefault && 'border-primary ring-1 ring-primary')}
              >
                <div className="mb-3 flex items-center gap-2">
                  <Badge tone={typeTone(addr.type)}>{addr.type}</Badge>
                  {addr.isDefault && <Badge tone="primary">Default</Badge>}
                </div>
                <div className="flex-1 space-y-1">
                  <p className="text-sm leading-relaxed text-navy">{addr.address}</p>
                  {addr.landmark && <p className="text-sm text-slate-500">Near: {addr.landmark}</p>}
                  <p className="text-sm text-slate-500">{addr.city}, {addr.state} - {addr.pincode}</p>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" leftIcon={<Pencil className="h-3.5 w-3.5" />} onClick={() => handleEdit(addr)}>
                    Edit
                  </Button>
                  {!addr.isDefault && (
                    <Button size="sm" variant="secondary" leftIcon={<Star className="h-3.5 w-3.5" />} onClick={() => setAsDefault(addr.id)}>
                      Set Default
                    </Button>
                  )}
                  <Button size="sm" variant="danger" leftIcon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => handleDelete(addr.id)}>
                    Delete
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </CustomerDashboardLayout>
  )
}
