"use client"

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from '@/components/ToastProvider'
import CustomerDashboardLayout from '@/components/CustomerDashboardLayout'
import { Badge, Button, Card, CardHeader, EmptyState, Input, StatCard, cn } from '@/components/ui'
import { gsap, useGSAP, MOTION_OK } from '@/lib/gsap'
import { CheckCircle2, Clock, Copy, IndianRupee, Loader2, Lightbulb, Mail, MessageCircle, Users, XCircle } from 'lucide-react'

interface ReferralData {
  referralCode: string
  totalReferrals: number
  successfulReferrals: number
  pendingReferrals: number
  totalEarnings: number
  referralHistory: ReferralRecord[]
  bonusStructure: BonusInfo[]
}

interface ReferralRecord {
  id: string
  refereeEmail: string
  refereeName?: string
  status: 'PENDING' | 'COMPLETED' | 'EXPIRED'
  bonusEarned: number
  dateReferred: string
  dateCompleted?: string
}

interface BonusInfo {
  condition: string
  bonus: number
  type: 'POINTS' | 'CASH' | 'DISCOUNT'
}

export default function CustomerReferralsPage() {
  const router = useRouter()
  const toast = useToast()
  const rootRef = useRef<HTMLDivElement>(null)
  const [referralData, setReferralData] = useState<ReferralData | null>(null)
  const [loading, setLoading] = useState(true)
  const [sharing, setSharing] = useState(false)
  const [userEmail, setUserEmail] = useState('')
  const [userName, setUserName] = useState('')
  const [newReferralEmail, setNewReferralEmail] = useState('')
  const [sendingInvite, setSendingInvite] = useState(false)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap.from('[data-anim="ref"]', { y: 16, opacity: 0, duration: 0.45, stagger: 0.07, ease: 'power2.out', clearProps: 'all' })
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

    fetchReferralData()
  }, [])

  const fetchReferralData = async () => {
    try {
      const userId = localStorage.getItem('userId')
      const userRole = localStorage.getItem('userRole')
      const userEmail = localStorage.getItem('userEmail')

      if (!userId || userRole !== 'CUSTOMER') {
        router.push('/auth/signin')
        return
      }

      const response = await fetch('/api/customer/referrals', {
        headers: {
        }
      })

      if (response.ok) {
        const data = await response.json()
        setReferralData(data.referral)
      } else {
        toast.error('Error', 'Failed to fetch referral data')
      }
    } catch (error) {
      console.error('Error fetching referral data:', error)
      toast.error('Error', 'Failed to fetch referral data')
    } finally {
      setLoading(false)
    }
  }

  const shareReferralCode = async (method: 'copy' | 'whatsapp' | 'email') => {
    setSharing(true)

    try {
      const referralLink = `${window.location.origin}/auth/signup?ref=${referralData?.referralCode}`
      const shareText = `Join Washland and get your laundry done hassle-free! Use my referral code ${referralData?.referralCode} and we both get amazing rewards. Sign up here: ${referralLink}`

      switch (method) {
        case 'copy':
          await navigator.clipboard.writeText(shareText)
          toast.success('Success', 'Referral text copied to clipboard!')
          break

        case 'whatsapp':
          const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`
          window.open(whatsappUrl, '_blank')
          break

        case 'email':
          const mailtoUrl = `mailto:?subject=Join Washland with my referral&body=${encodeURIComponent(shareText)}`
          window.open(mailtoUrl, '_blank')
          break
      }
    } catch (error) {
      console.error('Error sharing referral:', error)
      toast.error('Error', 'Failed to share referral')
    } finally {
      setSharing(false)
    }
  }

  const sendInvite = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!newReferralEmail) {
      toast.error('Error', 'Please enter an email address')
      return
    }

    setSendingInvite(true)

    try {
      const userId = localStorage.getItem('userId')
      const userRole = localStorage.getItem('userRole')
      const userEmail = localStorage.getItem('userEmail')

      const response = await fetch('/api/customer/referrals/invite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: newReferralEmail
        })
      })

      if (response.ok) {
        toast.success('Success', 'Invitation sent successfully!')
        setNewReferralEmail('')
        fetchReferralData() // Refresh data
      } else {
        const errorData = await response.json()
        toast.error('Error', errorData.error || 'Failed to send invitation')
      }
    } catch (error) {
      console.error('Error sending invite:', error)
      toast.error('Error', 'Failed to send invitation')
    } finally {
      setSendingInvite(false)
    }
  }

  if (loading) {
    return (
      <CustomerDashboardLayout currentPage="referrals" userEmail={userEmail} userName={userName}>
        <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-500" role="status">
          <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden />
          <p className="text-sm">Loading referral data...</p>
        </div>
      </CustomerDashboardLayout>
    )
  }

  const statusTone = (s: ReferralRecord['status']) => (s === 'COMPLETED' ? 'success' : s === 'PENDING' ? 'warning' : 'danger')

  return (
    <CustomerDashboardLayout currentPage="referrals" userEmail={userEmail} userName={userName}>
      <div ref={rootRef} className="mx-auto max-w-5xl space-y-6">
        <div data-anim="ref">
          <h1 className="text-2xl font-bold text-navy">Refer Friends &amp; Earn</h1>
          <p className="text-sm text-slate-500">Share Washland with friends and earn rewards for every successful referral</p>
        </div>

        <div data-anim="ref" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard label="Total Referrals" value={referralData?.totalReferrals || 0} icon={<Users className="h-5 w-5" />} />
          <StatCard label="Successful" value={referralData?.successfulReferrals || 0} icon={<CheckCircle2 className="h-5 w-5" />} />
          <StatCard label="Pending" value={referralData?.pendingReferrals || 0} icon={<Clock className="h-5 w-5" />} />
          <StatCard label="Total Earned" value={`₹${referralData?.totalEarnings || 0}`} icon={<IndianRupee className="h-5 w-5" />} />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card data-anim="ref" padding="lg">
            <CardHeader title="Your Referral Code" />
            <div className="mb-5 rounded-lg border-2 border-dashed border-primary bg-background p-5 text-center">
              <div className="font-mono text-2xl font-bold tracking-widest text-primary break-all">
                {referralData?.referralCode || 'LOADING...'}
              </div>
              <p className="mt-1 text-sm text-slate-500">Share this code with friends</p>
            </div>

            <p className="mb-1.5 text-sm font-medium text-navy">Quick Share</p>
            <div className="mb-5 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Button leftIcon={<Copy className="h-4 w-4" />} onClick={() => shareReferralCode('copy')} disabled={sharing}>
                Copy Text
              </Button>
              <Button variant="secondary" leftIcon={<MessageCircle className="h-4 w-4" />} onClick={() => shareReferralCode('whatsapp')} disabled={sharing}>
                WhatsApp
              </Button>
              <Button variant="secondary" leftIcon={<Mail className="h-4 w-4" />} onClick={() => shareReferralCode('email')} disabled={sharing}>
                Email
              </Button>
            </div>

            <p className="mb-1.5 text-sm font-medium text-navy">Send Personal Invite</p>
            <form onSubmit={sendInvite} className="flex items-start gap-2">
              <Input
                type="email"
                aria-label="Friend's email address"
                value={newReferralEmail}
                onChange={(e) => setNewReferralEmail(e.target.value)}
                placeholder="friend@example.com"
              />
              <Button type="submit" loading={sendingInvite} className="shrink-0">
                {sendingInvite ? 'Sending...' : 'Send'}
              </Button>
            </form>
          </Card>

          <Card data-anim="ref" padding="lg">
            <CardHeader title="Referral Rewards" />
            <div className="grid gap-3">
              {referralData?.bonusStructure?.map((bonus, index) => (
                <div key={index} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background p-3">
                  <span className="text-sm text-slate-600">{bonus.condition}</span>
                  <span
                    className={cn(
                      'shrink-0 text-base font-bold',
                      bonus.type === 'POINTS' ? 'text-warning' : bonus.type === 'CASH' ? 'text-accent' : 'text-primary'
                    )}
                  >
                    {bonus.type === 'POINTS' ? `${bonus.bonus} pts` : bonus.type === 'CASH' ? `₹${bonus.bonus}` : `${bonus.bonus}% off`}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-5 rounded-lg border border-sky-200 bg-sky-50 p-3">
              <p className="mb-1 flex items-center gap-1.5 text-sm font-medium text-sky-800">
                <Lightbulb className="h-4 w-4" aria-hidden /> Pro Tip
              </p>
              <p className="text-[0.8125rem] text-sky-700">
                Your friends get a welcome bonus too! Share the love and grow your earnings together.
              </p>
            </div>
          </Card>
        </div>

        <Card data-anim="ref" padding="lg">
          <CardHeader title="Referral History" />
          {referralData?.referralHistory?.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              title="No referrals yet"
              description="Start sharing your referral code to see your referrals here"
              className="border-0"
            />
          ) : (
            <ul className="grid gap-3">
              {referralData?.referralHistory?.map((referral) => (
                <li
                  key={referral.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background p-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white',
                        referral.status === 'COMPLETED' ? 'bg-accent' : referral.status === 'PENDING' ? 'bg-amber-500' : 'bg-danger'
                      )}
                      aria-hidden
                    >
                      {referral.status === 'COMPLETED' ? <CheckCircle2 className="h-5 w-5" /> : referral.status === 'PENDING' ? <Clock className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-navy">{referral.refereeName || referral.refereeEmail}</p>
                      <p className="text-xs text-slate-500">
                        Referred on {new Date(referral.dateReferred).toLocaleDateString()}
                        {referral.dateCompleted && ` • Completed on ${new Date(referral.dateCompleted).toLocaleDateString()}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className={cn('text-base font-bold', referral.status === 'COMPLETED' ? 'text-accent' : 'text-slate-500')}>
                      {referral.status === 'COMPLETED' ? `+₹${referral.bonusEarned}` : '₹0'}
                    </span>
                    <Badge tone={statusTone(referral.status)} className="capitalize">{referral.status.toLowerCase()}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </CustomerDashboardLayout>
  )
}
