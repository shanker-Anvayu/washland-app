import Link from "next/link"
import Image from "next/image"
import { MessageCircle, Phone, Mail } from "lucide-react"

// Real business contact details (unchanged from the previous footer, phone unified).
const PHONE_DISPLAY = "+91 98884 77748"
const PHONE_TEL = "tel:+919888477748"
const WHATSAPP_URL = "https://wa.me/919888477748"
const EMAIL = "washland.drycleaners@gmail.com"

const SERVICE_LINKS = [
  "Dry Cleaning",
  "Laundry Service",
  "Shoe Cleaning",
  "Saree Care",
  "Bag & Leather Cleaning",
  "Curtain Cleaning",
]

export default function PublicFooter() {
  return (
    <footer className="bg-[#0B192C] text-slate-300">
      <div className="mx-auto max-w-7xl px-4 pb-6 pt-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="mb-4 flex items-center gap-3">
              <Image src="/logo2.png" alt="Washland logo" width={32} height={32} className="h-8 w-8" />
              <span className="text-xl font-semibold text-white">Washland</span>
            </div>
            <p className="text-sm leading-relaxed text-slate-400">
              Premium dry cleaning and laundry services with convenient pickup &amp; delivery.
            </p>
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 transition-colors hover:border-primary hover:text-white"
            >
              <MessageCircle className="h-4 w-4" aria-hidden /> Chat on WhatsApp
            </a>
          </div>

          <div>
            <h4 className="mb-4 text-sm font-semibold uppercase tracking-wide text-white">Services</h4>
            <ul className="space-y-2 text-sm">
              {SERVICE_LINKS.map((label) => (
                <li key={label}>
                  <Link href="/book-service" className="text-slate-400 transition-colors hover:text-white">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="mb-4 text-sm font-semibold uppercase tracking-wide text-white">Company</h4>
            <ul className="space-y-2 text-sm">
              <li><Link href="/pricing" className="text-slate-400 transition-colors hover:text-white">Pricing</Link></li>
              <li><Link href="/locations" className="text-slate-400 transition-colors hover:text-white">Locations</Link></li>
              <li><Link href="/contact" className="text-slate-400 transition-colors hover:text-white">Contact</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="mb-4 text-sm font-semibold uppercase tracking-wide text-white">Contact Info</h4>
            <ul className="space-y-3 text-sm">
              <li className="flex items-start gap-2">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                <a href={PHONE_TEL} className="hover:text-white">{PHONE_DISPLAY}</a>
              </li>
              <li className="flex items-start gap-2">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                <a href={`mailto:${EMAIL}`} className="break-all hover:text-white">{EMAIL}</a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 space-y-1 border-t border-slate-700 pt-6 text-center text-sm text-slate-400">
          <p>Payments: UPI, Credit/Debit cards (Razorpay) · WhatsApp: {PHONE_DISPLAY}</p>
          <p>
            © 2025 Washland. All rights reserved. Powered by{" "}
            <a href="https://anvayuone.com" target="_blank" rel="noopener noreferrer" className="text-sky-400 hover:text-sky-300">
              AnvayuOne
            </a>
          </p>
        </div>
      </div>
    </footer>
  )
}
