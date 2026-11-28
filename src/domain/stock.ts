import type { Quote } from './types'

export const STOCK_PRICE_ENDPOINT = '/api/stock'
const SYMBOL_PATTERN = /^[A-Z0-9]{2,10}$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * The Netlify function returns whole VND and a Unix timestamp in seconds.
 * The DNSE chart API itself quotes prices in thousands of VND; the function
 * normalises that so the browser never has to guess the unit.
 */
export function parseStockPrice(payload: unknown, fallback: Date = new Date()): Quote {
  if (!isRecord(payload)) throw new Error('invalid-stock-price')

  const symbol =
    typeof payload.symbol === 'string' ? payload.symbol.trim().toUpperCase() : ''
  const price = typeof payload.price === 'number' ? payload.price : Number.NaN
  if (!SYMBOL_PATTERN.test(symbol) || !Number.isFinite(price) || price <= 0) {
    throw new Error('invalid-stock-price')
  }

  const fetchedAt =
    typeof payload.time === 'number' && Number.isFinite(payload.time) && payload.time > 0
      ? new Date(payload.time * 1000).toISOString()
      : fallback.toISOString()

  return {
    id: `stock:${symbol}`,
    kind: 'stock',
    symbol,
    market: Math.round(price),
    buyBack: Math.round(price),
    currency: 'VND',
    fetchedAt,
    source: 'dnse',
  }
}

export async function fetchStockQuote(
  symbol: string,
  fetcher: typeof fetch = fetch,
): Promise<Quote> {
  const normalized = symbol.trim().toUpperCase()
  if (!SYMBOL_PATTERN.test(normalized)) throw new Error('invalid-symbol')

  let response: Response
  try {
    response = await fetcher(
      `${STOCK_PRICE_ENDPOINT}?symbol=${encodeURIComponent(normalized)}`,
      { headers: { Accept: 'application/json' } },
    )
  } catch {
    throw new Error('stock-network')
  }

  if (!response.ok) throw new Error(`stock-${response.status}`)

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new Error('invalid-stock-price')
  }

  return parseStockPrice(payload)
}
