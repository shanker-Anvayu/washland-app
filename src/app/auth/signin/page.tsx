"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { signIn, getSession } from "next-auth/react"
import { useRouter } from "next/navigation"
import PhoneOtp, { type OtpVerified } from '@/components/otp/PhoneOtp'
import { AuthCard, AuthAlert } from "@/components/auth/AuthCard"
import { Button, Input, cn } from "@/components/ui"
import { Mail, Lock } from "lucide-react"
import { readSafeNext } from "@/lib/safe-next"

export default function SignInPage() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState("")
  const router = useRouter()
  const [method, setMethod] = useState<'password' | 'otp'>('password')
  const [mobile, setMobile] = useState("")
  const [otp, setOtp] = useState<OtpVerified | null>(null)
  const [nextPath, setNextPath] = useState<string | null>(null)
  useEffect(() => setNextPath(readSafeNext()), [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError("")

    try {
      if (method === 'otp' && !otp) {
        setError("Verify your mobile number first")
        return
      }
      const result = method === 'otp' && otp
        ? await signIn("otp", { phone: otp.phone, token: otp.token, redirect: false })
        : await signIn("credentials", { email, password, redirect: false })

      if (result?.error) {
        if (method === 'otp') {
          setOtp(null)
          setError("Could not sign in with this mobile number. Try again or use email and password.")
        } else {
          setError("Invalid email or password")
        }
      } else if (result?.ok) {
        // Get the session to determine redirect based on role
        const session = await getSession()
        if (session?.user) {
          // Store user data in localStorage for dashboard access
          localStorage.setItem('userId', session.user.id)
          localStorage.setItem('userEmail', session.user.email || '')
          localStorage.setItem('userRole', session.user.role)
          localStorage.setItem('userName', `${session.user.firstName} ${session.user.lastName}`)

          // Dispatch event to notify Header component
          window.dispatchEvent(new CustomEvent('auth:session', {
            detail: {
              role: session.user.role,
              email: session.user.email,
              id: session.user.id,
              name: `${session.user.firstName} ${session.user.lastName}`
            }
          }))

          switch (session.user.role) {
            case "SUPER_ADMIN":
              router.push("/washland/dashboard")
              break
            case "FRANCHISE_ADMIN":
              router.push("/admin/dashboard")
              break
            case "STORE_ADMIN":
              router.push("/admin/dashboard")
              break
            case "CUSTOMER":
              router.push(nextPath || "/customer/dashboard")
              break
            case "RIDER":
              router.push("/rider/dashboard")
              break
            default:
              router.push("/")
          }
        } else {
          setError("Authentication failed - no session")
        }
      } else {
        setError("Authentication failed")
      }
    } catch (err) {
      setError("An error occurred. Please try again.")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AuthCard
      title="Sign in"
      subtitle="Welcome back — sign in to continue"
      footer={
        <>
          Don&apos;t have an account?{" "}
          <Link href={nextPath ? `/auth/signup?next=${encodeURIComponent(nextPath)}` : "/auth/signup"} className="font-medium text-primary hover:text-primary-hover">
            Create one — it only takes a minute
          </Link>
        </>
      }
    >
      <div role="tablist" className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
        {(['password', 'otp'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={method === m}
            onClick={() => { setMethod(m); setError('') }}
            className={cn(
              "h-9 cursor-pointer rounded-md text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary",
              method === m ? "bg-surface text-primary shadow-sm" : "text-slate-600 hover:text-navy"
            )}
          >
            {m === 'password' ? 'Email & password' : 'Mobile OTP'}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {method === 'otp' ? (
          <div>
            <Input
              type="tel"
              id="mobile"
              label="Mobile number"
              autoComplete="tel"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="10-digit mobile number"
              required
            />
            <PhoneOtp phone={mobile} purpose="LOGIN" verified={otp} onVerified={setOtp} sendLabel="Send login code" />
            <p className="mt-2 text-xs text-slate-500">For customer accounts with a registered mobile number.</p>
          </div>
        ) : (
          <>
            <Input
              type="email"
              id="email"
              label="Email"
              autoComplete="email"
              leftIcon={<Mail className="h-4 w-4" aria-hidden />}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <div>
              <Input
                type="password"
                id="password"
                label="Password"
                autoComplete="current-password"
                leftIcon={<Lock className="h-4 w-4" aria-hidden />}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <div className="mt-2 text-right">
                <Link href="/auth/forgot-password" className="text-sm font-medium text-primary hover:text-primary-hover">
                  Forgot password?
                </Link>
              </div>
            </div>
          </>
        )}

        {error && <AuthAlert>{error}</AuthAlert>}

        <Button
          type="submit"
          size="lg"
          className="w-full"
          loading={isLoading}
          disabled={method === 'otp' && !otp}
        >
          {isLoading ? "Signing in..." : "Sign In"}
        </Button>
      </form>
    </AuthCard>
  )
}
