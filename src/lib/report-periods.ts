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
