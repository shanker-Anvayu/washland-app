"use client"

/**
 * Browser helper: pay for an ORDER, WALLET_TOPUP or SUBSCRIPTION.
 *  - Asks the server to create (or reuse) a gateway order. The server decides the amount.
 *  - mode "razorpay": opens real Razorpay Checkout (checkout.js).
 *  - mode "mock" (local dev/tests only; impossible in production): a confirm dialog
 *    simulates the popup and the dev-only mock endpoint returns a signed callback.
 *  - Either way the result is confirmed by POST /api/payments/razorpay/verify.
 */
export type PayPurpose = "ORDER" | "WALLET_TOPUP" | "SUBSCRIPTION"
export type PayOutcome = { status: "paid" | "pending" | "failed" | "dismissed" | "refunding"; message?: string }

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void; on: (event: string, cb: (resp: any) => void) => void }
  }
}

let scriptPromise: Promise<void> | null = null
function loadCheckoutScript() {
  if (typeof window !== "undefined" && window.Razorpay) return Promise.resolve()
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script")
    s.src = "https://checkout.razorpay.com/v1/checkout.js"
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      scriptPromise = null
      reject(new Error("Could not load Razorpay Checkout"))
    }
    document.body.appendChild(s)
  })
  return scriptPromise
}

const postJson = async (url: string, body: unknown) => {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
  return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) }
}

async function verify(resp: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }): Promise<PayOutcome> {
  const r = await postJson("/api/payments/razorpay/verify", resp)
  if (r.ok && r.data?.status === "paid") return { status: "paid" }
  if (r.ok && r.data?.status === "refunding") return { status: "refunding", message: "This item was already paid or is no longer payable. A full refund has been requested." }
  if (r.status === 202) return { status: "pending", message: r.data?.message || "Payment is being confirmed." }
  return { status: "failed", message: r.data?.error || "Payment could not be verified" }
}

export async function payWithRazorpay(purpose: PayPurpose, targetId: string): Promise<PayOutcome> {
  const created = await postJson("/api/payments/razorpay/order", { purpose, targetId })
  if (!created.ok) return { status: "failed", message: created.data?.error || "Could not start payment" }
  const p = created.data as {
    mode: "razorpay" | "mock"
    keyId: string
    razorpayOrderId: string
    amount: number
    currency: string
    name: string
    description: string
    prefill: Record<string, string | undefined>
  }
  const rupees = (p.amount / 100).toFixed(2)

  if (p.mode === "mock") {
    const pay = window.confirm(
      `MOCK PAYMENT (development only, no real money)\n\n${p.description}\nAmount: ₹${rupees}\n\nOK = simulate a successful payment\nCancel = simulate a failed payment`
    )
    const mock = await postJson("/api/payments/mock/checkout", { razorpayOrderId: p.razorpayOrderId, outcome: pay ? "success" : "failure" })
    if (!pay || !mock.ok) {
      await postJson("/api/payments/razorpay/failure", { razorpay_order_id: p.razorpayOrderId, reason: mock.data?.error?.description || "Mock payment failed" })
      return { status: "failed", message: "Payment failed. You can try again." }
    }
    return verify(mock.data)
  }

  await loadCheckoutScript()
  return new Promise<PayOutcome>((resolve) => {
    let settled = false
    const done = (o: PayOutcome) => {
      if (!settled) {
        settled = true
        resolve(o)
      }
    }
    const rzp = new window.Razorpay!({
      key: p.keyId,
      amount: p.amount,
      currency: p.currency,
      name: p.name,
      description: p.description,
      order_id: p.razorpayOrderId,
      prefill: p.prefill,
      theme: { color: "#1e40af" },
      handler: async (resp: any) => done(await verify(resp)),
      modal: { ondismiss: () => done({ status: "dismissed", message: "Payment was not completed." }) },
    })
    rzp.on("payment.failed", async (resp: any) => {
      await postJson("/api/payments/razorpay/failure", { razorpay_order_id: p.razorpayOrderId, reason: resp?.error?.description })
      done({ status: "failed", message: resp?.error?.description || "Payment failed. You can try again." })
    })
    rzp.open()
  })
}
