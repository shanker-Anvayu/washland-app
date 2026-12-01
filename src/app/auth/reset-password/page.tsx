'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { KeyRound, TriangleAlert, Loader2 } from 'lucide-react'
import { AuthCard, AuthAlert } from '@/components/auth/AuthCard'
import { Button, Input, buttonStyles } from '@/components/ui'

function ResetPasswordForm() {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [token, setToken] = useState('')

  const router = useRouter()
  const searchParams = useSearchParams()

  useEffect(() => {
    const tokenParam = searchParams.get('token')
    if (tokenParam) {
      setToken(tokenParam)
    } else {
      setError('Invalid reset link. Please request a new password reset.')
    }
  }, [searchParams])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError('')
    setMessage('')

    if (password !== confirmPassword) {
      setError('Passwords do not match')
      setIsLoading(false)
      return
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters long')
      setIsLoading(false)
      return
    }

    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ token, newPassword: password }),
      })

      const data = await response.json()

      if (response.ok) {
        setMessage('Password reset successfully! Redirecting to sign in...')
        setTimeout(() => {
          router.push('/auth/signin')
        }, 2000)
      } else {
        setError(data.error || 'Something went wrong')
      }
    } catch (err) {
      setError('Network error. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  if (!token) {
    return (
      <AuthCard
        icon={
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-danger">
            <TriangleAlert className="h-6 w-6" aria-hidden />
          </div>
        }
        title="Invalid Reset Link"
        subtitle="This password reset link is invalid or has expired."
      >
        <Link href="/auth/forgot-password" className={buttonStyles({ size: 'lg', className: 'w-full' })}>
          Request a new password reset
        </Link>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      icon={
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-sky-100 text-primary">
          <KeyRound className="h-6 w-6" aria-hidden />
        </div>
      }
      title="Set new password"
      subtitle="Enter your new password below."
      footer={
        <Link href="/auth/signin" className="font-medium text-primary hover:text-primary-hover">
          Back to sign in
        </Link>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit}>
        <Input
          id="password"
          name="password"
          type="password"
          label="New Password"
          autoComplete="new-password"
          required
          placeholder="New password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Input
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          label="Confirm New Password"
          autoComplete="new-password"
          required
          placeholder="Confirm new password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />

        {error && <AuthAlert>{error}</AuthAlert>}
        {message && <AuthAlert kind="success">{message}</AuthAlert>}

        <Button type="submit" size="lg" className="w-full" loading={isLoading}>
          {isLoading ? 'Resetting...' : 'Reset password'}
        </Button>
      </form>
    </AuthCard>
  )
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-background">
        <Loader2 className="h-10 w-10 animate-spin text-primary" aria-label="Loading" />
      </div>
    }>
      <ResetPasswordForm />
    </Suspense>
  )
}
