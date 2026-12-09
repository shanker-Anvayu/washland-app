/**
 * Server-side WhatsApp sender for order confirmations / bills (server-only).
 *
 * Configure with environment variables (see .env.example):
 *   WHATSAPP_MODE = dry-run (default) | cloud | webhook | off
 *     dry-run : nothing leaves the server; the message is logged and reported as "dry_run".
 *               Safe default for development, tests and before a provider is contracted.
 *     cloud   : Meta WhatsApp Cloud API  (WHATSAPP_PHONE_NUMBER_ID + WHATSAPP_ACCESS_TOKEN,
 *               optional WHATSAPP_API_VERSION, default v20.0). Sends a free-form text message by default.
 *               Business-initiated messages outside the 24h window need an approved template: set
 *               WHATSAPP_TEMPLATE_NAME (+ WHATSAPP_TEMPLATE_LANG, default en) and the template receives four
 *               body variables: {{1}} customer name, {{2}} order number, {{3}} grand total, {{4}} payment status.
 *     webhook : POST JSON { to, text, orderNumber, ... } to WHATSAPP_WEBHOOK_URL (optional bearer WHATSAPP_WEBHOOK_TOKEN)
 *               — use this to bridge to MSG91 / Twilio / Gupshup / your own gateway.
 *     off     : disabled.
 *
 * Sending NEVER throws and never blocks order creation: failures are returned as { status: "failed" }.
 * Staff can always fall back to the wa.me "Share Bill on WhatsApp" button.
 */
import { sanitizeWaPhone } from "@/lib/walk-in"

export type WhatsAppResult = {
  status: "sent" | "dry_run" | "failed" | "skipped"
  mode: string
  detail?: string
}

export interface WhatsAppMessage {
  /** Customer mobile (any format; sanitised). */
  to: string
  /** Full itemized bill text. */
  text: string
  /** Used for templates / webhook metadata. */
  meta?: { customerName?: string; orderNumber?: string; total?: string; paymentStatus?: string }
}

const TIMEOUT_MS = Number(process.env.WHATSAPP_TIMEOUT_MS) > 0 ? Number(process.env.WHATSAPP_TIMEOUT_MS) : 8000

export function whatsappMode(): "dry-run" | "cloud" | "webhook" | "off" {
  const m = (process.env.WHATSAPP_MODE || "dry-run").toLowerCase()
  return m === "cloud" || m === "webhook" || m === "off" ? m : "dry-run"
}

async function postJson(url: string, body: unknown, headers: Record<string, string>) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    })
  } finally {
    clearTimeout(timer)
  }
}

export async function sendWhatsAppMessage(msg: WhatsAppMessage): Promise<WhatsAppResult> {
  const mode = whatsappMode()
  if (mode === "off") return { status: "skipped", mode, detail: "WhatsApp sending is disabled" }
  const to = sanitizeWaPhone(msg.to)
  if (!to) return { status: "skipped", mode, detail: "No valid customer mobile number" }

  try {
    if (mode === "dry-run") {
      console.info(`[whatsapp:dry-run] to=+${to} order=${msg.meta?.orderNumber ?? "-"} chars=${msg.text.length}`)
      return { status: "dry_run", mode, detail: "Dry-run: message logged, not delivered" }
    }

    if (mode === "webhook") {
      const url = process.env.WHATSAPP_WEBHOOK_URL
      if (!url) return { status: "failed", mode, detail: "WHATSAPP_WEBHOOK_URL is not set" }
      const token = process.env.WHATSAPP_WEBHOOK_TOKEN
      const res = await postJson(url, { to, text: msg.text, ...msg.meta }, token ? { authorization: `Bearer ${token}` } : {})
      return res.ok ? { status: "sent", mode } : { status: "failed", mode, detail: `Webhook responded HTTP ${res.status}` }
    }

    // cloud
    const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID
    const token = process.env.WHATSAPP_ACCESS_TOKEN
    if (!phoneId || !token) return { status: "failed", mode, detail: "WHATSAPP_PHONE_NUMBER_ID / WHATSAPP_ACCESS_TOKEN are not set" }
    const version = process.env.WHATSAPP_API_VERSION || "v20.0"
    const template = process.env.WHATSAPP_TEMPLATE_NAME
    const payload = template
      ? {
          messaging_product: "whatsapp",
          to,
          type: "template",
          template: {
            name: template,
            language: { code: process.env.WHATSAPP_TEMPLATE_LANG || "en" },
            components: [
              {
                type: "body",
                parameters: [msg.meta?.customerName, msg.meta?.orderNumber, msg.meta?.total, msg.meta?.paymentStatus].map((t) => ({
                  type: "text",
                  text: String(t ?? "-"),
                })),
              },
            ],
          },
        }
      : { messaging_product: "whatsapp", to, type: "text", text: { preview_url: false, body: msg.text } }
    const res = await postJson(`https://graph.facebook.com/${version}/${phoneId}/messages`, payload, { authorization: `Bearer ${token}` })
    return res.ok ? { status: "sent", mode } : { status: "failed", mode, detail: `WhatsApp Cloud API responded HTTP ${res.status}` }
  } catch (err) {
    return { status: "failed", mode, detail: err instanceof Error && err.name === "AbortError" ? "WhatsApp request timed out" : "WhatsApp provider unreachable" }
  }
}
