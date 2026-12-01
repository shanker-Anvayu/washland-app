"use client"

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Clock, Receipt, Wallet } from 'lucide-react'
import { useToast } from '@/components/ToastProvider'
import { payWithRazorpay } from '@/lib/payments/client'
import CustomerDashboardLayout from '@/components/CustomerDashboardLayout'
import { Badge, Button, Card, CardHeader, EmptyState, Input, StatCard, type BadgeTone } from '@/components/ui'
import { gsap, useGSAP, MOTION_OK } from '@/lib/gsap'

interface WalletTransaction {
  id: string
  type: 'CREDIT' | 'DEBIT'
  amount: number
  source: string
  status: string
  metadata?: unknown
  createdAt: string
}

interface WalletPayload {
  walletBalance: number
  pendingTopups: number
  totalSpent: number
  transactions: WalletTransaction[]
}

function statusTone(status: string): BadgeTone {
  const s = status.toUpperCase()
  if (['COMPLETED', 'SUCCESS', 'PAID', 'CAPTURED', 'POSTED'].includes(s)) return 'success'
  if (s === 'PENDING') return 'warning'
  if (['FAILED', 'CANCELLED', 'REJECTED'].includes(s)) return 'danger'
  return 'neutral'
}

export default function CustomerWalletPage() {
  const toast = useToast()
  const pageRef = useRef<HTMLDivElement>(null)
  const [userEmail, setUserEmail] = useState('')
  const [userName, setUserName] = useState('Customer')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [amount, setAmount] = useState('')
  const [wallet, setWallet] = useState<WalletPayload | null>(null)

  useEffect(() => {
    setUserEmail(localStorage.getItem('userEmail') || '')
    setUserName(localStorage.getItem('userName') || 'Customer')
    void loadWallet()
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

  async function loadWallet() {
    try {
      setLoading(true)
      const response = await fetch('/api/customer/wallet')
      const payload = await response.json()
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.error || 'Failed to fetch wallet data')
      }
      setWallet(payload.wallet)
    } catch (error) {
      toast.error('Error', error instanceof Error ? error.message : 'Failed to fetch wallet data')
    } finally {
      setLoading(false)
    }
  }

  async function requestTopup(e: React.FormEvent) {
    e.preventDefault()

    const parsedAmount = Number(amount)
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      toast.error('Error', 'Enter a valid amount')
      return
    }

    try {
      setSubmitting(true)
      const response = await fetch('/api/customer/wallet/add-money', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ amount: parsedAmount }),
      })

      const payload = await response.json()
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.error || 'Failed to create top-up request')
      }

      // Pay for the pending top-up. The balance is credited only after the payment is verified.
      const outcome = await payWithRazorpay('WALLET_TOPUP', payload.topup.topupId)
      if (outcome.status === 'paid') {
        toast.success('Wallet Topped Up', `₹${Number(payload.topup.amount).toFixed(2)} added to your wallet`)
        setAmount('')
      } else if (outcome.status === 'pending') {
        toast.success('Payment Processing', outcome.message || 'Your wallet will be credited once the payment is confirmed')
      } else {
        toast.error('Payment Not Completed', outcome.message || 'Your wallet was not charged or credited')
      }
      await loadWallet()
    } catch (error) {
      toast.error('Error', error instanceof Error ? error.message : 'Failed to request top-up')
    } finally {
      setSubmitting(false)
    }
  }

  const transactions = useMemo(() => wallet?.transactions ?? [], [wallet])

  return (
    <CustomerDashboardLayout currentPage="wallet" userEmail={userEmail} userName={userName}>
      <div ref={pageRef} className="mx-auto max-w-5xl">
        <div data-anim className="mb-6">
          <h1 className="text-2xl font-bold text-navy sm:text-3xl">Wallet</h1>
          <p className="mt-1 text-sm text-slate-500">Balance, top-up requests, and transaction history</p>
        </div>

        {loading ? (
          <Card className="py-10 text-center text-slate-500" role="status">Loading wallet data...</Card>
        ) : (
          <div className="space-y-6">
            <section data-anim className="rounded-xl bg-gradient-to-br from-primary to-primary-hover p-6 text-white shadow-sm">
              <div className="flex items-center gap-2 text-sm font-medium text-sky-100">
                <Wallet className="h-4 w-4" aria-hidden />
                Wallet Balance
              </div>
              <p className="mt-2 text-4xl font-bold tracking-tight">INR {(wallet?.walletBalance ?? 0).toFixed(2)}</p>
            </section>

            <div data-anim className="grid gap-4 sm:grid-cols-2">
              <StatCard label="Pending Topups" value={`INR ${(wallet?.pendingTopups ?? 0).toFixed(2)}`} icon={<Clock className="h-5 w-5" />} />
              <StatCard label="Total Spent" value={`INR ${(wallet?.totalSpent ?? 0).toFixed(2)}`} icon={<Receipt className="h-5 w-5" />} />
            </div>

            <Card data-anim>
              <CardHeader title="Request Wallet Topup" />
              <form onSubmit={requestTopup} className="flex flex-wrap items-start gap-3">
                <div className="min-w-52 flex-1">
                  <Input
                    aria-label="Amount"
                    type="number"
                    min="10"
                    step="0.01"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    placeholder="Amount"
                  />
                </div>
                <Button type="submit" loading={submitting}>
                  {submitting ? 'Submitting...' : 'Create Topup Request'}
                </Button>
              </form>
            </Card>

            <Card data-anim padding="none">
              <div className="p-5 pb-0">
                <CardHeader title="Recent Wallet Transactions" />
              </div>
              {transactions.length === 0 ? (
                <div className="px-5 pb-5">
                  <EmptyState title="No transactions yet." icon={<Receipt className="h-6 w-6" />} />
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {transactions.map((transaction) => {
                    const debit = transaction.type === 'DEBIT'
                    return (
                      <li key={transaction.id} className="flex items-center gap-3 px-5 py-3">
                        <span
                          className={
                            debit
                              ? 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-50 text-danger'
                              : 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-accent'
                          }
                          aria-hidden
                        >
                          {debit ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownLeft className="h-4 w-4" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-navy">
                            {debit ? '-' : '+'} INR {transaction.amount.toFixed(2)}
                          </div>
                          <div className="truncate text-sm text-slate-500">{transaction.source}</div>
                          <div className="text-xs text-slate-400">{new Date(transaction.createdAt).toLocaleString()}</div>
                        </div>
                        <Badge tone={statusTone(transaction.status)}>{transaction.status}</Badge>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>
          </div>
        )}
      </div>
    </CustomerDashboardLayout>
  )
}
