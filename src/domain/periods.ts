import type { Locale } from './types'

const PERIOD_RE = /^(\d{4})-Q([1-4])$/

export function isValidPeriod(period: string): boolean {
  return PERIOD_RE.test(period)
}

export function isValidIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const [, year, month, day] = match
  const date = new Date(0)
  date.setUTCHours(0, 0, 0, 0)
  date.setUTCFullYear(Number(year), Number(month) - 1, Number(day))
  return (
    date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() === Number(month) - 1 &&
    date.getUTCDate() === Number(day)
  )
}

export function periodFromParts(year: number, quarter: number): string {
  if (!Number.isInteger(year) || year < 1900 || year > 2200) {
    throw new Error(`Invalid year: ${year}`)
  }
  if (!Number.isInteger(quarter) || quarter < 1 || quarter > 4) {
    throw new Error(`Invalid quarter: ${quarter}`)
  }
  return `${year}-Q${quarter}`
}

function parts(period: string): { year: number; quarter: number } {
  const match = PERIOD_RE.exec(period)
  if (!match) throw new Error(`Invalid period: ${period}`)
  return { year: Number(match[1]), quarter: Number(match[2]) }
}

export function periodOfDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) throw new Error(`Invalid date: ${isoDate}`)
  const year = Number(match[1])
  const month = Number(match[2])
  if (month < 1 || month > 12) throw new Error(`Invalid date: ${isoDate}`)
  return periodFromParts(year, Math.floor((month - 1) / 3) + 1)
}

export function periodStart(period: string): string {
  const { year, quarter } = parts(period)
  const month = String((quarter - 1) * 3 + 1).padStart(2, '0')
  return `${year}-${month}-01`
}

export function periodEnd(period: string): string {
  const { year, quarter } = parts(period)
  const month = quarter * 3
  const day = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function snapshotEndDate(period: string): string {
  return isValidPeriod(period) ? periodEnd(period) : period
}

export function snapshotLabel(period: string, locale: Locale): string {
  return isValidPeriod(period) ? periodLabel(period, locale) : formatDate(period, locale)
}

export function nextIsoDate(isoDate: string): string {
  const date = parseIsoDate(isoDate)
  date.setDate(date.getDate() + 1)
  return todayIso(date)
}

/** Same calendar day one year earlier, clamping Feb 29 to Feb 28 in non-leap years. */
export function yearBefore(isoDate: string): string {
  const date = parseIsoDate(isoDate)
  const year = date.getFullYear() - 1
  const month = date.getMonth()
  const day = Math.min(date.getDate(), new Date(year, month + 1, 0).getDate())
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function previousPeriod(period: string): string {
  const { year, quarter } = parts(period)
  return quarter === 1 ? periodFromParts(year - 1, 4) : periodFromParts(year, quarter - 1)
}

export function nextPeriod(period: string): string {
  const { year, quarter } = parts(period)
  return quarter === 4 ? periodFromParts(year + 1, 1) : periodFromParts(year, quarter + 1)
}

export function comparePeriods(a: string, b: string): number {
  return a.localeCompare(b)
}

export function periodLabel(period: string, _locale: Locale): string {
  const { year, quarter } = parts(period)
  return `Quý ${quarter}/${year}`
}

export function currentPeriod(now: Date = new Date()): string {
  return periodFromParts(now.getFullYear(), Math.floor(now.getMonth() / 3) + 1)
}

export function todayIso(now: Date = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Parses YYYY-MM-DD into a local date without timezone drift. */
export function parseIsoDate(isoDate: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) throw new Error(`Invalid date: ${isoDate}`)
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
}

export function formatDate(isoDate: string, _locale: Locale): string {
  const date = parseIsoDate(isoDate)
  return new Intl.DateTimeFormat('vi-VN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

export function formatShortDate(isoDate: string, _locale: Locale): string {
  const date = parseIsoDate(isoDate)
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)
}

export function formatDateTime(iso: string, _locale: Locale): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('vi-VN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

/** Lists the last `count` quarters, newest first, ending at `end`. */
export function recentPeriods(end: string, count: number): string[] {
  const out: string[] = []
  let cursor = end
  for (let i = 0; i < count; i++) {
    out.push(cursor)
    cursor = previousPeriod(cursor)
  }
  return out
}
