"use client"

import { useEffect, useRef, useState } from 'react'
import PhoneOtp, { type OtpVerified } from '@/components/otp/PhoneOtp'
import { useRouter } from 'next/navigation'
import { useToast } from '@/components/ToastProvider'
import CustomerDashboardLayout from '@/components/CustomerDashboardLayout'
import { Button, Card, CardHeader, Input } from '@/components/ui'
import { gsap, useGSAP, MOTION_OK } from '@/lib/gsap'
import { Loader2 } from 'lucide-react'

interface UserProfile {
  id: string
  email: string
  firstName: string
  lastName: string
  phone: string
  createdAt: string
}

export default function CustomerProfilePage() {
  const router = useRouter()
  const toast = useToast()
  const rootRef = useRef<HTMLDivElement>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [userEmail, setUserEmail] = useState('')
  const [userName, setUserName] = useState('')

  // Form fields
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phone, setPhone] = useState('')
  const [savedPhone, setSavedPhone] = useState('')
  const [phoneOtp, setPhoneOtp] = useState<OtpVerified | null>(null)
  const [savedVerified, setSavedVerified] = useState(false)
  const phoneChanged = phone.trim() !== '' && phone.trim() !== savedPhone
  // A saved number that was never OTP-verified can be verified in place (optional; name edits still save).
  const showPhoneOtp = phoneChanged || (phone.trim() !== '' && !savedVerified)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap.from('[data-anim="prof"]', { y: 16, opacity: 0, duration: 0.45, stagger: 0.1, ease: 'power2.out', clearProps: 'all' })
      })
      return () => mm.revert()
    },
    { scope: rootRef, dependencies: [loading] }
  )

  useEffect(() => {
    const email = localStorage.getItem('userEmail') || ''
    const name = localStorage.getItem('userName') || 'Customer'
    setUserEmail(email)
    setUserName(name)

    fetchProfile()
  }, [])

  const fetchProfile = async () => {
    try {
      const userId = localStorage.getItem('userId')
      const userRole = localStorage.getItem('userRole')
      const userEmail = localStorage.getItem('userEmail')

      if (!userId || userRole !== 'CUSTOMER') {
        router.push('/auth/signin')
        return
      }

      const response = await fetch('/api/customer/profile', {
        headers: {
        }
      })

      if (response.ok) {
        const data = await response.json()
        setProfile(data.profile)
        setFirstName(data.profile.firstName)
        setLastName(data.profile.lastName)
        setPhone(data.profile.phone || '')
      setSavedPhone(data.profile.phone || '')
      setSavedVerified(Boolean(data.profile.verifiedPhone))
      } else {
        toast.error('Error', 'Failed to fetch profile')
      }
    } catch (error) {
      console.error('Error fetching profile:', error)
      toast.error('Error', 'Failed to fetch profile')
    } finally {
      setLoading(false)
    }
  }

  const updateProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (phoneChanged && !phoneOtp) {
      toast.error('Verify mobile number', 'Please verify the new mobile number with the code we send to it.')
      return
    }
    setSaving(true)

    try {
      const userId = localStorage.getItem('userId')
      const userRole = localStorage.getItem('userRole')
      const userEmail = localStorage.getItem('userEmail')

      const response = await fetch('/api/customer/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          firstName,
          lastName,
          phone,
          phoneOtpToken: showPhoneOtp ? phoneOtp?.token : undefined
        })
      })

      if (response.ok) {
        const data = await response.json()
        setProfile(data.profile)
        setPhone(data.profile.phone || '')
        setSavedPhone(data.profile.phone || '')
        setSavedVerified(Boolean(data.profile.verifiedPhone))
        setPhoneOtp(null)
        toast.success('Success', 'Profile updated successfully')
      } else {
        const errorData = await response.json()
        toast.error('Error', errorData.error || 'Failed to update profile')
      }
    } catch (error) {
      console.error('Error updating profile:', error)
      toast.error('Error', 'Failed to update profile')
    } finally {
      setSaving(false)
    }
  }

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault()

    if (newPassword !== confirmPassword) {
      toast.error('Error', 'New passwords do not match')
      return
    }

    if (newPassword.length < 6) {
      toast.error('Error', 'New password must be at least 6 characters')
      return
    }

    setSaving(true)

    try {
      const userId = localStorage.getItem('userId')
      const userRole = localStorage.getItem('userRole')
      const userEmail = localStorage.getItem('userEmail')

      const response = await fetch('/api/customer/change-password', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          currentPassword,
          newPassword
        })
      })

      if (response.ok) {
        setCurrentPassword('')
        setNewPassword('')
        setConfirmPassword('')
        toast.success('Success', 'Password changed successfully')
      } else {
        const errorData = await response.json()
        toast.error('Error', errorData.error || 'Failed to change password')
      }
    } catch (error) {
      console.error('Error changing password:', error)
      toast.error('Error', 'Failed to change password')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <CustomerDashboardLayout currentPage="profile" userEmail={userEmail} userName={userName}>
        <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-500" role="status">
          <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden />
          <p className="text-sm">Loading profile...</p>
        </div>
      </CustomerDashboardLayout>
    )
  }

  return (
    <CustomerDashboardLayout currentPage="profile" userEmail={userEmail} userName={userName}>
      <div ref={rootRef} className="mx-auto max-w-3xl space-y-6">
        <div data-anim="prof">
          <h1 className="text-2xl font-bold text-navy">My Profile</h1>
          <p className="text-sm text-slate-500">Manage your personal information and account settings</p>
        </div>

        <Card data-anim="prof" padding="lg">
          <CardHeader title="Personal Information" />
          <form onSubmit={updateProfile} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="First Name *" type="text" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
              <Input label="Last Name *" type="text" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
            </div>

            <Input
              label="Email Address"
              type="email"
              value={profile?.email || ''}
              disabled
              hint="Email cannot be changed. Contact support if needed."
              readOnly
            />

            <div>
              <Input
                label="Phone Number"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 9876543210"
              />
              {showPhoneOtp && (
                <div className="mt-3">
                  <PhoneOtp phone={phone} purpose="PHONE_CHANGE" verified={phoneOtp} onVerified={setPhoneOtp} sendLabel={phoneChanged ? "Verify new number" : "Verify this number"} />
                </div>
              )}
            </div>

            <Button type="submit" loading={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </form>
        </Card>

        <Card data-anim="prof" padding="lg">
          <CardHeader title="Change Password" />
          <form onSubmit={changePassword} className="space-y-4">
            <Input
              label="Current Password *"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="New Password *"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={6}
              />
              <Input
                label="Confirm New Password *"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={6}
              />
            </div>
            <Button type="submit" variant="danger" loading={saving}>
              {saving ? 'Changing...' : 'Change Password'}
            </Button>
          </form>
        </Card>

        <Card data-anim="prof" padding="lg">
          <CardHeader title="Account Information" />
          <dl className="divide-y divide-border text-sm">
            <div className="flex justify-between py-3">
              <dt className="text-slate-500">Account Type:</dt>
              <dd className="font-medium text-navy">Customer</dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-500">Member Since:</dt>
              <dd className="font-medium text-navy">
                {profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString() : 'N/A'}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-3">
              <dt className="text-slate-500">Customer ID:</dt>
              <dd className="break-all font-mono font-medium text-navy">{profile?.id || 'N/A'}</dd>
            </div>
          </dl>
        </Card>
      </div>
    </CustomerDashboardLayout>
  )
}
