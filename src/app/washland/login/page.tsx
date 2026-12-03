"use client"

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { loginToStore } from '@/lib/admin-session'

export default function WashlandLogin() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setIsLoading(true)
    setError('')

    try {
      // Verifies store access, creates the session and auto-selects the (single) Washland store.
      const result = await loginToStore(email, password)

      if (!result.ok) {
        setError(result.error)
        setIsLoading(false)
        return
      }
      // Super admins get the Washland portal; store staff land on their store dashboard.
      router.push(result.role === 'SUPER_ADMIN' ? '/washland/dashboard' : '/admin/dashboard')
    } catch (err) {
      setError('An error occurred during login')
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center" style={{ position: 'relative' }}>
      <div className="card" style={{ maxWidth: 520, width: '100%', padding: '1.25rem', borderRadius: 12, boxShadow: '0 6px 18px rgba(15,23,42,0.06)' }}>
        <div style={{ textAlign: 'center', marginBottom: 14 }}>
          <Image src="/logo-trimmed.png" alt="Washland" width={690} height={188} unoptimized priority style={{ height: 72, width: "auto", margin: "0 auto" }} />
          <p style={{ color: '#6b7280', marginTop: 8 }}>Washland team — sign in to manage your store</p>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
          {error && (
            <div style={{ padding: 12, backgroundColor: '#fef2f2', color: '#dc2626', borderRadius: 8, fontSize: 14 }}>
              {error}
            </div>
          )}
          <label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: 14, color: '#374151' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M3 8l8.5 5L20 8" stroke="#6b7280" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
              Email
            </div>
            <input 
              type="email"
              value={email} 
              onChange={(e) => setEmail(e.target.value)} 
              style={{ width: '100%', padding: 12, borderRadius: 8, border: '1px solid #e5e7eb' }} 
              required
            />
          </label>
          <label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: 14, color: '#374151' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><rect x="3" y="11" width="18" height="10" rx="2" stroke="#6b7280" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
              Password
            </div>
            <input 
              type="password" 
              value={password} 
              onChange={(e) => setPassword(e.target.value)} 
              style={{ width: '100%', padding: 12, borderRadius: 8, border: '1px solid #e5e7eb' }} 
              required
            />
          </label>

          <div style={{ display: 'flex', gap: 8 }}>
            <button 
              type="submit" 
              disabled={isLoading}
              style={{ 
                background: isLoading ? '#9ca3af' : 'var(--brand-blue)', 
                color: 'white', 
                padding: '0.7rem 1.1rem', 
                borderRadius: 8, 
                border: 'none',
                cursor: isLoading ? 'not-allowed' : 'pointer'
              }}
            >
              {isLoading ? 'Signing in…' : 'Sign in'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
