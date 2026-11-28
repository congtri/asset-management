import { roundVnd } from './money'
import type { Locale, Quote } from './types'

export const GOLD_API_URL = 'https://www.vang.today/api/prices'
export const DEFAULT_GOLD_PRODUCT = 'SJL1L10'

export interface GoldProduct {
  /** Product code used by the vang.today API. */
  code: string
  /** English display name. */
  name: string
  /** Vietnamese display name, matching vang.today's own labels. */
  viName: string
  /** Bars and rings have different buy/sell spreads in the Vietnamese market. */
  category: 'bar' | 'ring'
  /** Common symbols people may already have typed into the app. */
  aliases: string[]
}

/**
 * Vietnamese gold products returned by vang.today. XAUUSD is deliberately
 * excluded because it is quoted in USD per ounce, not VND per tael.
 * Names follow the Vietnamese labels on vang.today.
 */
export const GOLD_PRODUCTS: GoldProduct[] = [
  {
    code: 'SJL1L10',
    name: 'SJC gold bar',
    viName: 'Vàng miếng SJC',
    category: 'bar',
    aliases: ['SJC', 'SJC9999', 'SJCBAR', 'VANGSJC', 'MIENGSJC', 'VANGMIENG'],
  },
  {
    code: 'BTSJC',
    name: 'Bao Tin gold bar',
    viName: 'Vàng miếng Bảo Tín',
    category: 'bar',
    aliases: ['BAOTIN', 'BAOTINSJC'],
  },
  {
    code: 'DOHNL',
    name: 'DOJI Hanoi',
    viName: 'Vàng DOJI Hà Nội',
    category: 'bar',
    aliases: ['DOJIHN', 'DOJIHANOI'],
  },
  {
    code: 'DOHCML',
    name: 'DOJI HCM',
    viName: 'Vàng DOJI HCM',
    category: 'bar',
    aliases: ['DOJIHCM'],
  },
  {
    code: 'VNGSJC',
    name: 'VN Gold bar',
    viName: 'Vàng miếng VN Gold',
    category: 'bar',
    aliases: ['VNGOLD'],
  },
  {
    code: 'VIETTINMSJC',
    name: 'Viettin gold bar',
    viName: 'Vàng miếng Viettin',
    category: 'bar',
    aliases: ['VIETTIN'],
  },
  {
    code: 'PQHNVM',
    name: 'PNJ Hanoi',
    viName: 'Vàng PNJ Hà Nội',
    category: 'bar',
    aliases: ['PNJ'],
  },
  {
    code: 'SJ9999',
    name: 'SJC ring',
    viName: 'Vàng nhẫn SJC',
    category: 'ring',
    aliases: ['SJCRING', 'NHANSJC'],
  },
  {
    code: 'DOJINHTV',
    name: 'DOJI ring',
    viName: 'Nhẫn DOJI',
    category: 'ring',
    aliases: ['DOJI', 'DOJIRING', 'NHANDOJI', 'DOJITRANGSUC', 'NUTRANG'],
  },
  {
    code: 'BT9999NTT',
    name: 'Bao Tin 9999 ring',
    viName: 'Nhẫn Bảo Tín 9999',
    category: 'ring',
    aliases: ['BAOTIN9999', 'BAOTINRING'],
  },
  {
    code: 'PQHN24NTT',
    name: 'PNJ 24K ring',
    viName: 'Nhẫn PNJ 24K',
    category: 'ring',
    aliases: ['PNJ24K', 'PNJRING'],
  },
]

export type GoldPriceErrorCode = 'network' | 'invalid'

export class GoldPriceError extends Error {
  readonly code: GoldPriceErrorCode

  constructor(code: GoldPriceErrorCode) {
    super(code)
    this.name = 'GoldPriceError'
    this.code = code
  }
}

function compact(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]/g, '')
}

/** Resolves old free-text symbols such as `SJC` or `DOJI` to API product codes. */
export function goldProductCode(symbol: string | undefined): string {
  const value = compact(symbol ?? '')
  if (!value) return DEFAULT_GOLD_PRODUCT
  const product = GOLD_PRODUCTS.find(
    (item) => item.code === value || item.aliases.includes(value),
  )
  return product?.code ?? value
}

export function goldProductName(symbol: string | undefined): string {
  const code = goldProductCode(symbol)
  return GOLD_PRODUCTS.find((item) => item.code === code)?.name ?? code
}

/** Display label for a product. Vietnamese users see vang.today's own labels. */
export function goldProductLabel(symbol: string | undefined, locale: Locale): string {
  const code = goldProductCode(symbol)
  const product = GOLD_PRODUCTS.find((item) => item.code === code)
  if (!product) return code
  return locale === 'vi' ? product.viName : product.name
}

export function goldProductCategory(symbol: string | undefined): 'bar' | 'ring' | null {
  const code = goldProductCode(symbol)
  return GOLD_PRODUCTS.find((item) => item.code === code)?.category ?? null
}

function normalizeUnit(unit: string | undefined): string {
  return compact(unit ?? '')
}

/**
 * vang.today quotes VND per tael (lượng). Convert that price to the unit the
 * asset is tracked in. Unknown units are treated as tael.
 */
export function goldUnitFactor(unit: string | undefined): number {
  switch (normalizeUnit(unit)) {
    case '':
    case 'TAEL':
    case 'LUONG':
    case 'CAY':
      return 1
    case 'CHI':
      return 0.1
    case 'PHAN':
      return 0.01
    case 'G':
    case 'GAM':
    case 'GRAM':
      return 1 / 37.5
    case 'KG':
    case 'KILOGRAM':
      return 1000 / 37.5
    case 'OZ':
    case 'OUNCE':
      return 1 / 1.205653
    default:
      return 1
  }
}

export function goldPricePerUnit(
  quote: Quote,
  basis: 'buyBack' | 'market',
  unit: string | undefined,
): number {
  const perTael = basis === 'buyBack' ? quote.buyBack : quote.market
  return roundVnd(perTael * goldUnitFactor(unit))
}

interface VangPrice {
  name?: unknown
  buy?: unknown
  sell?: unknown
  currency?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function timestampToIso(value: unknown, fallback: Date): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return fallback.toISOString()
  }
  const milliseconds = value > 1_000_000_000_000 ? value : value * 1000
  const date = new Date(milliseconds)
  return Number.isNaN(date.getTime()) ? fallback.toISOString() : date.toISOString()
}

/**
 * Validates a vang.today response and turns the VND products into quotes.
 * `buy` is what a shop pays you (buy-back); `sell` is the shop's selling price.
 */
export function parseGoldPrices(
  payload: unknown,
  at: Date = new Date(),
): Map<string, Quote> {
  if (!isRecord(payload) || payload.success !== true || !isRecord(payload.prices)) {
    throw new GoldPriceError('invalid')
  }

  const fetchedAt = timestampToIso(payload.timestamp, at)
  const quotes = new Map<string, Quote>()

  for (const product of GOLD_PRODUCTS) {
    const raw = payload.prices[product.code]
    if (!isRecord(raw)) continue
    const price = raw as VangPrice
    if (price.currency !== 'VND') continue
    if (typeof price.buy !== 'number' || typeof price.sell !== 'number') continue
    if (!Number.isFinite(price.buy) || !Number.isFinite(price.sell)) continue
    if (price.buy <= 0 || price.sell <= 0) continue

    quotes.set(product.code, {
      id: `gold:${product.code}`,
      kind: 'gold',
      symbol: product.code,
      market: roundVnd(price.sell),
      buyBack: roundVnd(price.buy),
      currency: 'VND',
      fetchedAt,
      source: 'vang.today',
    })
  }

  if (quotes.size === 0) throw new GoldPriceError('invalid')
  return quotes
}

export async function fetchGoldQuotes(
  fetcher: typeof fetch = fetch,
  at: Date = new Date(),
): Promise<Map<string, Quote>> {
  let response: Response
  try {
    response = await fetcher(GOLD_API_URL, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(12_000),
    })
  } catch {
    throw new GoldPriceError('network')
  }

  if (!response.ok) throw new GoldPriceError('network')

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new GoldPriceError('invalid')
  }

  return parseGoldPrices(payload, at)
}
