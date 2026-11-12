/**
 * Payment gateway abstraction.
 *
 * Modes (see getPaymentMode):
 *  - "razorpay": real Razorpay REST API (Test or Live keys from env).
 *  - "mock":     in-process fake for local development and automated tests.
 *                NEVER available when NODE_ENV === "production".
 *  - "disabled": production without credentials → payment endpoints return 503.
 *
 * Signatures are HMAC-SHA256 exactly as Razorpay documents, so the same
 * verification code runs in both modes; only the secrets differ.
 */
import crypto from "crypto"

export type PaymentMode = "razorpay" | "mock" | "disabled"

export interface GatewayOrder {
  id: string
  amount: number // paise
  currency: string
  status: string
}

export interface GatewayPayment {
  id: string
  order_id: string
  amount: number // paise
  currency: string
  status: "created" | "authorized" | "captured" | "refunded" | "failed"
  error_description?: string | null
}

export interface GatewayRefund {
  id: string
  payment_id: string
  amount: number
  status: "pending" | "processed" | "failed"
}

export interface PaymentGateway {
  readonly mode: Exclude<PaymentMode, "disabled">
  readonly keyId: string
  createOrder(input: { amount: number; currency: string; receipt: string; notes: Record<string, string> }): Promise<GatewayOrder>
  fetchPayment(paymentId: string): Promise<GatewayPayment>
  createRefund(input: { paymentId: string; amount: number; notes: Record<string, string> }): Promise<GatewayRefund>
}

export class PaymentConfigError extends Error {
  readonly status = 503
}

// Mock-only secrets. These are NOT credentials: they only work in mock mode,
// which is impossible in production builds.
export const MOCK_KEY_ID = "rzp_mock_local"
export const MOCK_KEY_SECRET = "mock_key_secret_local_only"
export const MOCK_WEBHOOK_SECRET = "mock_webhook_secret_local_only"

const isProduction = () => process.env.NODE_ENV === "production"

export function getPaymentMode(): PaymentMode {
  const hasKeys = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET)
  const requested = (process.env.PAYMENT_GATEWAY_MODE || "").toLowerCase()
  if (requested === "mock") return isProduction() ? "disabled" : "mock"
  if (requested === "razorpay") return hasKeys ? "razorpay" : "disabled"
  if (hasKeys) return "razorpay"
  return isProduction() ? "disabled" : "mock"
}

export function keySecret(): string {
  const mode = getPaymentMode()
  if (mode === "razorpay") return process.env.RAZORPAY_KEY_SECRET as string
  if (mode === "mock") return MOCK_KEY_SECRET
  throw new PaymentConfigError("Online payments are not configured")
}

export function webhookSecret(): string | null {
  const mode = getPaymentMode()
  if (mode === "razorpay") return process.env.RAZORPAY_WEBHOOK_SECRET || null
  if (mode === "mock") return process.env.RAZORPAY_WEBHOOK_SECRET || MOCK_WEBHOOK_SECRET
  return null
}

function hmacHex(secret: string, data: string) {
  return crypto.createHmac("sha256", secret).update(data).digest("hex")
}

function safeEqualHex(a: string, b: string) {
  const ab = Buffer.from(a || "", "utf8")
  const bb = Buffer.from(b || "", "utf8")
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb)
}

/** Checkout callback signature: HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean {
  if (!orderId || !paymentId || !signature) return false
  return safeEqualHex(hmacHex(keySecret(), `${orderId}|${paymentId}`), signature)
}

/** Webhook signature: HMAC_SHA256(raw request body, webhook_secret). */
export function verifyWebhookSignature(rawBody: string, signature: string | null): boolean {
  const secret = webhookSecret()
  if (!secret || !signature) return false
  return safeEqualHex(hmacHex(secret, rawBody), signature)
}

export function signCheckout(orderId: string, paymentId: string) {
  return hmacHex(keySecret(), `${orderId}|${paymentId}`)
}

// ----------------------------------------------------------------- Razorpay (real)
class RazorpayGateway implements PaymentGateway {
  readonly mode = "razorpay" as const
  readonly keyId = process.env.RAZORPAY_KEY_ID as string
  private auth = "Basic " + Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64")

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`https://api.razorpay.com/v1${path}`, {
      method,
      headers: { Authorization: this.auth, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      // Fail fast instead of hanging a request if Razorpay is slow or unreachable.
      signal: AbortSignal.timeout(Number(process.env.RAZORPAY_TIMEOUT_MS) > 0 ? Number(process.env.RAZORPAY_TIMEOUT_MS) : 15_000),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      const msg = (data as any)?.error?.description || `Razorpay API error (${res.status})`
      throw new Error(msg)
    }
    return data as T
  }

  createOrder(input: { amount: number; currency: string; receipt: string; notes: Record<string, string> }) {
    return this.call<GatewayOrder>("POST", "/orders", input)
  }
  fetchPayment(paymentId: string) {
    return this.call<GatewayPayment>("GET", `/payments/${encodeURIComponent(paymentId)}`)
  }
  createRefund(input: { paymentId: string; amount: number; notes: Record<string, string> }) {
    return this.call<GatewayRefund>("POST", `/payments/${encodeURIComponent(input.paymentId)}/refund`, {
      amount: input.amount,
      speed: "normal",
      notes: input.notes,
    })
  }
}

// ----------------------------------------------------------------- Mock (dev/test only)
interface MockState {
  orders: Map<string, GatewayOrder>
  payments: Map<string, GatewayPayment>
  refundCreateFails: boolean
}
function mockState(): MockState {
  const g = globalThis as unknown as { __washlandMockRazorpay?: MockState }
  // Shared across route bundles in the same dev/test server process.
  g.__washlandMockRazorpay ??= { orders: new Map(), payments: new Map(), refundCreateFails: false }
  return g.__washlandMockRazorpay
}
const mockId = (prefix: string) => `${prefix}_mock${crypto.randomBytes(7).toString("hex")}`

class MockGateway implements PaymentGateway {
  readonly mode = "mock" as const
  readonly keyId = MOCK_KEY_ID

  async createOrder(input: { amount: number; currency: string; receipt: string; notes: Record<string, string> }) {
    const order: GatewayOrder = { id: mockId("order"), amount: input.amount, currency: input.currency, status: "created" }
    mockState().orders.set(order.id, order)
    return order
  }
  async fetchPayment(paymentId: string) {
    const p = mockState().payments.get(paymentId)
    if (!p) throw new Error("Mock payment not found")
    return p
  }
  async createRefund(input: { paymentId: string; amount: number }) {
    if (mockState().refundCreateFails) throw new Error("Mock: refund request rejected by gateway")
    return { id: mockId("rfnd"), payment_id: input.paymentId, amount: input.amount, status: "pending" as const }
  }
}

/** Mock-only helpers used by the dev mock-checkout endpoint and tests. */
export const mockGatewayControl = {
  assertAvailable() {
    if (getPaymentMode() !== "mock") throw new PaymentConfigError("Mock payments are not available")
  },
  completePayment(orderId: string, outcome: "success" | "failure") {
    this.assertAvailable()
    const order = mockState().orders.get(orderId)
    if (!order) throw new Error("Mock order not found")
    const payment: GatewayPayment = {
      id: mockId("pay"),
      order_id: orderId,
      amount: order.amount,
      currency: order.currency,
      status: outcome === "success" ? "captured" : "failed",
      error_description: outcome === "success" ? null : "Mock: payment declined",
    }
    mockState().payments.set(payment.id, payment)
    if (outcome === "success") order.status = "paid"
    return payment
  },
  setRefundCreateFails(value: boolean) {
    this.assertAvailable()
    mockState().refundCreateFails = value
  },
}

export function getGateway(): PaymentGateway {
  const mode = getPaymentMode()
  if (mode === "razorpay") return new RazorpayGateway()
  if (mode === "mock") return new MockGateway()
  throw new PaymentConfigError("Online payments are not configured")
}
