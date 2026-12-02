"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { CheckCircle2 } from "lucide-react"
import { useToast } from '@/components/ToastProvider'
import PhoneOtp, { type OtpVerified } from '@/components/otp/PhoneOtp'
import { AuthCard, AuthAlert } from "@/components/auth/AuthCard"
import { Button, Input } from "@/components/ui"
import { readSafeNext } from "@/lib/safe-next"

export default function SignUpPage() {
  const [nextPath, setNextPath] = useState<string | null>(null)
  useEffect(() => setNextPath(readSafeNext()), [])
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    confirmPassword: "",
    phone: "",
    referralCode: ""
  })
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState(false)
  const [otp, setOtp] = useState<OtpVerified | null>(null)
  const router = useRouter()
  const toast = useToast()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError("")

    if (formData.password !== formData.confirmPassword) {
      setError("Passwords do not match")
      setIsLoading(false)
      return
    }
    if (!otp) {
      setError("Please verify your mobile number first")
      setIsLoading(false)
      return
    }

    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          firstName: formData.firstName,
          lastName: formData.lastName,
          email: formData.email,
          password: formData.password,
          phone: formData.phone,
          otpToken: otp.token,
          referralCode: formData.referralCode
        })
      })

      const data = await response.json()

      if (response.ok) {
        setSuccess(true)
        toast.success("Account Created Successfully", "Redirecting you to sign in page...")
        setTimeout(() => {
          router.push(`/auth/signin?message=Account created successfully. Please sign in.${nextPath ? `&next=${encodeURIComponent(nextPath)}` : ""}`)
        }, 2000)
      } else {
        // Handle specific error types
        if (data.type === 'duplicate') {
          toast.error("Duplicate Information", data.error)
        } else {
          toast.error("Sign Up Failed", data.error || "An error occurred")
        }
        setError(data.error || "An error occurred")
      }
    } catch (err) {
      toast.error("Network Error", "An error occurred. Please try again.")
      setError("An error occurred. Please try again.")
    } finally {
      setIsLoading(false)
    }
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData(prev => ({
      ...prev,
      [e.target.name]: e.target.value
    }))
  }

  if (success) {
    return (
      <AuthCard
        icon={<CheckCircle2 className="h-12 w-12 text-accent" aria-hidden />}
        title="Welcome aboard — Account created!"
        subtitle="Redirecting to sign in so you can start booking services."
      >
        <p className="sr-only" role="status">Account created</p>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      size="lg"
      title="Create account"
      subtitle="Create your account — quick and secure"
      footer={
        <div className="space-y-3">
          <p>
            Already have an account?{" "}
            <Link href={nextPath ? `/auth/signin?next=${encodeURIComponent(nextPath)}` : "/auth/signin"} className="font-medium text-primary hover:text-primary-hover">
              Sign in
            </Link>
          </p>
          <p>
            <Link href="/" className="text-slate-500 hover:text-navy">
              ← Back to Home
            </Link>
          </p>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input id="firstName" name="firstName" label="First Name" autoComplete="given-name" value={formData.firstName} onChange={handleChange} required />
          <Input id="lastName" name="lastName" label="Last Name" autoComplete="family-name" value={formData.lastName} onChange={handleChange} required />
        </div>

        <Input type="email" id="email" name="email" label="Email Address" autoComplete="email" value={formData.email} onChange={handleChange} required />

        <div>
          <Input
            type="tel"
            id="phone"
            name="phone"
            label="Mobile Number"
            autoComplete="tel"
            value={formData.phone}
            onChange={handleChange}
            placeholder="10-digit mobile number"
            required
          />
          <PhoneOtp phone={formData.phone} purpose="SIGNUP" verified={otp} onVerified={setOtp} />
        </div>

        <Input id="referralCode" name="referralCode" label="Referral Code (Optional)" value={formData.referralCode} onChange={handleChange} placeholder="Ex. JOHN123" />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input type="password" id="password" name="password" label="Password" autoComplete="new-password" value={formData.password} onChange={handleChange} required minLength={6} />
          <Input type="password" id="confirmPassword" name="confirmPassword" label="Confirm Password" autoComplete="new-password" value={formData.confirmPassword} onChange={handleChange} required minLength={6} />
        </div>

        {error && <AuthAlert>{error}</AuthAlert>}

        <Button type="submit" size="lg" className="w-full" loading={isLoading} disabled={!otp}>
          {isLoading ? "Creating Account..." : "Create Account"}
        </Button>
      </form>
    </AuthCard>
  )
}
