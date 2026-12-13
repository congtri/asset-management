import type { Locale } from './types'

const INTL_LOCALE: Record<Locale, string> = { en: 'en-US', vi: 'vi-VN' }

/**
 * Asset values are always grouped with dots and read with a comma decimal,
 * regardless of the interface language: 1.000.000 or 10.000,32.
 */
const GROUPED_LOCALE = 'vi-VN'

export function roundVnd(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.round(value)
}

export interface FormatMoneyOptions {
  compact?: boolean
  signed?: boolean
  /** Show the currency symbol. Defaults to true. */
  currency?: boolean
}

export function formatMoney(
  value: number,
  locale: Locale,
  options: FormatMoneyOptions = {},
): string {
  const { compact = false, signed = false, currency = true } = options
  const rounded = roundVnd(value)
  const safe = rounded === 0 ? 0 : rounded
  const formatted = new Intl.NumberFormat(
    compact ? INTL_LOCALE[locale] : GROUPED_LOCALE,
    {
      style: currency ? 'currency' : 'decimal',
      currency: 'VND',
      maximumFractionDigits: compact ? 1 : 0,
      notation: compact ? 'compact' : 'standard',
      compactDisplay: 'short',
      signDisplay: signed ? 'exceptZero' : 'auto',
    },
  ).format(safe)
  return formatted
}

export function formatNumber(
  value: number,
  _locale: Locale,
  fractionDigits = 0,
): string {
  return new Intl.NumberFormat(GROUPED_LOCALE, {
    maximumFractionDigits: fractionDigits,
    minimumFractionDigits: 0,
  }).format(value)
}

export function formatPercent(fraction: number, locale: Locale, digits = 1): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale], {
    style: 'percent',
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  }).format(Number.isFinite(fraction) ? fraction : 0)
}

export function shareOf(part: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 0
  return Math.max(0, part) / total
}

const SUFFIXES: Array<[RegExp, number]> = [
  [/(nghìn|nghin)$/, 1e3],
  [/(triệu|trieu)$/, 1e6],
  [/(tỷ|ty)$/, 1e9],
  [/(billion)$/, 1e9],
  [/(million)$/, 1e6],
  [/(k)$/, 1e3],
  [/(tr)$/, 1e6],
  [/(m)$/, 1e6],
  [/(b)$/, 1e9],
]

function stripCurrency(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\u00a0/g, ' ')
    .replace(/[₫đ]/g, '')
    .replace(/vnd|vnđ/g, '')
    .replace(/\s/g, '')
}

function applySuffix(input: string): { body: string; multiplier: number } {
  for (const [pattern, multiplier] of SUFFIXES) {
    if (pattern.test(input)) {
      return { body: input.replace(pattern, ''), multiplier }
    }
  }
  return { body: input, multiplier: 1 }
}

/**
 * Normalises a human-typed number into a JS number.
 * Accepts both `1.234.567` and `1,234,567`, optional k/tr/m/b suffixes,
 * and treats a single separator followed by exactly three digits as a
 * thousands separator. Returns null for anything ambiguous or invalid.
 */
/** `1.234.567` and `1,234,567` are valid; `1,2,3,4` is not. */
function hasValidGrouping(value: string): boolean {
  const separators = value.match(/[.,]/g)
  if (!separators) return /^\d+$/.test(value)
  const separator = separators[0]
  if (!separators.every((item) => item === separator)) return false
  const parts = value.split(separator)
  if (!/^\d{1,3}$/.test(parts[0] ?? '')) return false
  return parts.slice(1).every((part) => /^\d{3}$/.test(part))
}

export function parseNumberInput(raw: string): number | null {
  let input = stripCurrency(raw)
  if (!input) return null
  if (input.startsWith('-')) return null

  const suffixed = applySuffix(input)
  input = suffixed.body.replace(/[.,]$/, '')
  if (!input || !/^\d[\d.,]*$/.test(input)) return null

  const lastDot = input.lastIndexOf('.')
  const lastComma = input.lastIndexOf(',')
  let normalized: string

  if (lastDot >= 0 && lastComma >= 0) {
    const decimalIndex = Math.max(lastDot, lastComma)
    const integerText = input.slice(0, decimalIndex)
    if (!hasValidGrouping(integerText)) return null
    const integerPart = integerText.replace(/[.,]/g, '')
    const fractionPart = input.slice(decimalIndex + 1)
    if (!/^\d*$/.test(fractionPart)) return null
    normalized = fractionPart ? `${integerPart}.${fractionPart}` : integerPart
  } else if (lastDot >= 0 || lastComma >= 0) {
    const separator = lastDot >= 0 ? '.' : ','
    const parts = input.split(separator)
    if (parts.length > 2) {
      if (!hasValidGrouping(input)) return null
      normalized = parts.join('')
    } else {
      const [head = '', tail = ''] = parts
      if (!/^\d+$/.test(tail)) return null
      if (tail.length === 3) {
        normalized = `${head}${tail}`
      } else {
        normalized = `${head}.${tail}`
      }
    }
  } else {
    normalized = input
  }

  if (!/^\d+(\.\d+)?$/.test(normalized)) return null
  const value = Number(normalized) * suffixed.multiplier
  if (!Number.isFinite(value)) return null
  return value
}

export function parseSignedNumberInput(raw: string): number | null {
  const input = raw.trim()
  const sign = input.startsWith('-') ? -1 : 1
  const value = parseNumberInput(sign < 0 ? input.slice(1) : input)
  return value === null ? null : sign * value
}

/** Money input: whole VND, no fractions. */
export function parseMoneyInput(raw: string): number | null {
  const value = parseNumberInput(raw)
  if (value === null) return null
  return roundVnd(value)
}

/** Quantity input: allows fractions, up to 4 decimal places. */
export function parseQuantityInput(raw: string): number | null {
  const value = parseNumberInput(raw)
  if (value === null) return null
  return Math.round(value * 10_000) / 10_000
}
