"use client"

import { useEffect, useMemo, useRef, useState } from 'react'
import { Award, Gift, History, Sparkles } from 'lucide-react'
import { useToast } from '@/components/ToastProvider'
import CustomerDashboardLayout from '@/components/CustomerDashboardLayout'
import { Badge, Button, Card, CardHeader, EmptyState, Input, StatCard } from '@/components/ui'
import { gsap, useGSAP, MOTION_OK } from '@/lib/gsap'

interface LoyaltyTransaction {
  id: string
  points: number
  source: string
  expiresAt: string | null
  createdAt: string
}

interface LoyaltyResponse {
  pointsBalance: number
  lifetimePointsEarned: number
  lifetimePointsRedeemed: number
  recentTransactions: LoyaltyTransaction[]
}

export default function CustomerLoyaltyPage() {
  const toast = useToast()
  const pageRef = useRef<HTMLDivElement>(null)
  const [userEmail, setUserEmail] = useState('')
  const [userName, setUserName] = useState('Customer')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [redeemPoints, setRedeemPoints] = useState('')
  const [loyalty, setLoyalty] = useState<LoyaltyResponse | null>(null)

  useEffect(() => {
    setUserEmail(localStorage.getItem('userEmail') || '')
    setUserName(localStorage.getItem('userName') || 'Customer')
    void loadLoyalty()
  }, [])

  useGSAP(
    () => {
      if (loading) return
      const mm = gsap.matchMedia()
      mm.add(MOTION_OK, () => {
        gsap.from('[data-anim]', { y: 14, opacity: 0, duration: 0.4, stagger: 0.08, ease: 'power2.out', clearProps: 'all' })
      })
      return () => mm.revert()
    },
    { scope: pageRef, dependencies: [loading] }
  )

  async function loadLoyalty() {
    try {
      setLoading(true)
      const response = await fetch('/api/customer/loyalty')
      const payload = await response.json()

      if (!response.ok || !payload?.success) {
        throw new Error(payload?.error || 'Failed to fetch loyalty data')
      }

      setLoyalty(payload.loyalty)
    } catch (error) {
      toast.error('Error', error instanceof Error ? error.message : 'Failed to fetch loyalty data')
    } finally {
      setLoading(false)
    }
  }

  async function redeem(e: React.FormEvent) {
    e.preventDefault()

    const points = Number(redeemPoints)
    if (!Number.isInteger(points) || points <= 0) {
      toast.error('Error', 'Enter a valid redeem points value')
      return
    }

    try {
      setSubmitting(true)
      const response = await fetch('/api/customer/loyalty/redeem', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ points }),
      })
      const payload = await response.json()

      if (!response.ok || !payload?.success) {
        throw new Error(payload?.error || 'Failed to redeem points')
      }

      toast.success('Redeemed', `Credited ${payload.redemption.creditedAmount} to your wallet`)
      setRedeemPoints('')
      await loadLoyalty()
    } catch (error) {
      toast.error('Error', error instanceof Error ? error.message : 'Failed to redeem points')
    } finally {
      setSubmitting(false)
    }
  }

  const recentTransactions = useMemo(() => loyalty?.recentTransactions ?? [], [loyalty])

  return (
    <CustomerDashboardLayout currentPage="loyalty" userEmail={userEmail} userName={userName}>
      <div ref={pageRef} className="mx-auto max-w-5xl">
        <div data-anim className="mb-6">
          <h1 className="text-2xl font-bold text-navy sm:text-3xl">Loyalty</h1>
          <p className="mt-1 text-sm text-slate-500">Track points and redeem to wallet credit</p>
        </div>

        {loading ? (
          <Card className="py-10 text-center text-slate-500" role="status">Loading loyalty data...</Card>
        ) : (
          <div className="space-y-6">
            <div data-anim className="grid gap-4 sm:grid-cols-3">
              <StatCard label="Points Balance" value={(loyalty?.pointsBalance ?? 0).toLocaleString()} icon={<Award className="h-5 w-5" />} />
              <StatCard label="Lifetime Earned" value={(loyalty?.lifetimePointsEarned ?? 0).toLocaleString()} icon={<Sparkles className="h-5 w-5" />} />
              <StatCard label="Lifetime Redeemed" value={(loyalty?.lifetimePointsRedeemed ?? 0).toLocaleString()} icon={<Gift className="h-5 w-5" />} />
            </div>

            <Card data-anim>
              <CardHeader title="Redeem Points" />
              <form onSubmit={redeem} className="flex flex-wrap items-start gap-3">
                <div className="min-w-52 flex-1">
                  <Input
                    aria-label="Points to redeem"
                    type="number"
                    min="1"
                    value={redeemPoints}
                    onChange={(event) => setRedeemPoints(event.target.value)}
                    placeholder="Points to redeem"
                  />
                </div>
                <Button type="submit" loading={submitting}>
                  {submitting ? 'Redeeming...' : 'Redeem to Wallet'}
                </Button>
              </form>
            </Card>

            <Card data-anim padding="none">
              <div className="p-5 pb-0">
                <CardHeader title="Recent Loyalty Transactions" />
              </div>
              {recentTransactions.length === 0 ? (
                <div className="px-5 pb-5">
                  <EmptyState title="No transactions yet." icon={<History className="h-6 w-6" />} />
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {recentTransactions.map((transaction) => (
                    <li key={transaction.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-navy">
                          {transaction.points > 0 ? '+' : ''}{transaction.points} points
                        </div>
                        <div className="truncate text-sm text-slate-500">{transaction.source}</div>
                        <div className="text-xs text-slate-400">{new Date(transaction.createdAt).toLocaleString()}</div>
                      </div>
                      <Badge tone={transaction.points > 0 ? 'success' : 'neutral'}>
                        {transaction.points > 0 ? 'Earned' : 'Deducted'}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        )}
      </div>
    </CustomerDashboardLayout>
  )
}
