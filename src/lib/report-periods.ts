/** Daily / monthly / quarterly report windows, computed in IST (the business timezone). */
export type ReportPeriod = "daily" | "monthly" | "quarterly"

const IST_MS = 5.5 * 60 * 60 * 1000

/** Shift a real instant so that its UTC fields read as IST wall-clock time. */
const toIst = (d: Date) => new Date(d.getTime() + IST_MS)
/** Build the real instant for an IST wall-clock Y-M-D 00:00. */
const fromIst = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d) - IST_MS)

export interface PeriodWindow {
  start: Date
  end: Date // exclusive
  label: string
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** `offset` 0 = current period, -1 = previous, ... */
export function periodWindow(period: ReportPeriod, offset = 0, now = new Date()): PeriodWindow {
  const t = toIst(now)
  const y = t.getUTCFullYear()
  const m = t.getUTCMonth()
  const d = t.getUTCDate()
  if (period === "daily") {
    const start = fromIst(y, m, d + offset)
    const end = fromIst(y, m, d + offset + 1)
    const s = toIst(start)
    return { start, end, label: `${s.getUTCDate()} ${MONTHS[s.getUTCMonth()]} ${s.getUTCFullYear()}` }
  }
  if (period === "monthly") {
    const start = fromIst(y, m + offset, 1)
    const end = fromIst(y, m + offset + 1, 1)
    const s = toIst(start)
    return { start, end, label: `${MONTHS[s.getUTCMonth()]} ${s.getUTCFullYear()}` }
  }
  const q = Math.floor(m / 3) + offset
  const start = fromIst(y, q * 3, 1)
  const end = fromIst(y, q * 3 + 3, 1)
  const s = toIst(start)
  return { start, end, label: `Q${Math.floor(s.getUTCMonth() / 3) + 1} ${s.getUTCFullYear()}` }
}

/** Sub-buckets used for the trend chart inside a window. */
export function trendBuckets(period: ReportPeriod, win: PeriodWindow): { key: string; label: string; start: Date; end: Date }[] {
  const out: { key: string; label: string; start: Date; end: Date }[] = []
  if (period === "daily") {
    for (let h = 0; h < 24; h += 3) {
      const start = new Date(win.start.getTime() + h * 3600_000)
      out.push({ key: String(h), label: `${String(h).padStart(2, "0")}:00`, start, end: new Date(start.getTime() + 3 * 3600_000) })
    }
  } else if (period === "monthly") {
    for (let start = new Date(win.start); start < win.end; start = new Date(start.getTime() + 86400_000)) {
      const s = toIst(start)
      out.push({ key: String(s.getUTCDate()), label: String(s.getUTCDate()), start, end: new Date(start.getTime() + 86400_000) })
    }
  } else {
    const s0 = toIst(win.start)
    for (let i = 0; i < 3; i++) {
      const start = fromIst(s0.getUTCFullYear(), s0.getUTCMonth() + i, 1)
      const end = fromIst(s0.getUTCFullYear(), s0.getUTCMonth() + i + 1, 1)
      out.push({ key: String(i), label: MONTHS[toIst(start).getUTCMonth()], start, end })
    }
  }
  return out
}

/* ------------------------------------------------------------------ custom ranges */

export const MAX_CUSTOM_RANGE_DAYS = 366

/**
 * Inclusive IST calendar-day range from "YYYY-MM-DD" to "YYYY-MM-DD" (e.g. 2026-12-01 → 2026-12-12 covers
 * 1 Dec 00:00 IST up to and including all of 12 Dec). `end` is exclusive, like the preset windows.
 * Returns an error string for bad input (unparseable, reversed, or longer than a year).
 */
export function customWindow(from: string | null | undefined, to: string | null | undefined): { ok: true; window: PeriodWindow; days: number } | { ok: false; error: string } {
  const parse = (v: string | null | undefined) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v ?? "")
    if (!m) return null
    const y = Number(m[1]), mo = Number(m[2]) - 1, d = Number(m[3])
    const probe = new Date(Date.UTC(y, mo, d))
    // Reject impossible dates such as 2026-02-31 (they would silently roll into March).
    if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo || probe.getUTCDate() !== d) return null
    return { y, mo, d }
  }
  const a = parse(from)
  const b = parse(to)
  if (!a || !b) return { ok: false, error: "Enter valid From and To dates" }
  const start = fromIst(a.y, a.mo, a.d)
  const end = fromIst(b.y, b.mo, b.d + 1)
  if (end <= start) return { ok: false, error: "The To date cannot be before the From date" }
  const days = Math.round((end.getTime() - start.getTime()) / 86400_000)
  if (days > MAX_CUSTOM_RANGE_DAYS) return { ok: false, error: `Choose a range of at most ${MAX_CUSTOM_RANGE_DAYS} days` }
  const fmt = (x: { y: number; mo: number; d: number }) => `${x.d} ${MONTHS[x.mo]} ${x.y}`
  const label = days === 1 ? fmt(a) : `${fmt(a)} – ${fmt(b)}`
  return { ok: true, window: { start, end, label }, days }
}

/** Trend buckets for a custom window: one per day (up to 62 days), otherwise one per week. */
export function customTrendBuckets(win: PeriodWindow): { key: string; label: string; start: Date; end: Date }[] {
  const days = Math.round((win.end.getTime() - win.start.getTime()) / 86400_000)
  const step = days <= 62 ? 1 : 7
  const out: { key: string; label: string; start: Date; end: Date }[] = []
  for (let start = new Date(win.start), i = 0; start < win.end; start = new Date(start.getTime() + step * 86400_000), i++) {
    const s = toIst(start)
    const end = new Date(Math.min(start.getTime() + step * 86400_000, win.end.getTime()))
    out.push({ key: String(i), label: `${s.getUTCDate()} ${MONTHS[s.getUTCMonth()]}`, start, end })
  }
  return out
}
