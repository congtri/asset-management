import { describe, expect, it } from 'vitest'
import { fetchStockQuote, parseStockPrice } from '../src/domain/stock'

describe('parseStockPrice', () => {
  it('turns the Netlify proxy response into a VND quote', () => {
    const quote = parseStockPrice({
      symbol: 'ASP',
      price: 12_250,
      time: 1_795_744_800,
      source: 'dnse',
    })
    expect(quote).toMatchObject({
      id: 'stock:ASP',
      kind: 'stock',
      symbol: 'ASP',
      market: 12_250,
      buyBack: 12_250,
      currency: 'VND',
      source: 'dnse',
      fetchedAt: new Date(1_795_744_800_000).toISOString(),
    })
  })

  it('accepts a lowercase symbol and rounds the price', () => {
    const quote = parseStockPrice({ symbol: 'fpt', price: 132_000.4 })
    expect(quote.symbol).toBe('FPT')
    expect(quote.market).toBe(132_000)
  })

  it('preserves a Yahoo source from the proxy response', () => {
    const quote = parseStockPrice({
      symbol: 'FPT',
      price: 47_600,
      time: 1_795_744_800,
      source: 'yahoo',
    })
    expect(quote.source).toBe('yahoo')
  })

  it('falls back to the current time when the upstream time is missing', () => {
    const at = new Date('2026-11-28T03:00:00.000Z')
    expect(parseStockPrice({ symbol: 'ASP', price: 12_250 }, at).fetchedAt).toBe(
      at.toISOString(),
    )
  })

  it('rejects invalid symbols and prices', () => {
    expect(() => parseStockPrice(null)).toThrow()
    expect(() => parseStockPrice({ symbol: '', price: 1 })).toThrow()
    expect(() => parseStockPrice({ symbol: 'ASP', price: 0 })).toThrow()
    expect(() => parseStockPrice({ symbol: 'ASP', price: '12.25' })).toThrow()
    expect(() => parseStockPrice({ price: 12_250 })).toThrow()
  })
})

describe('fetchStockQuote', () => {
  it('calls the same-origin Netlify endpoint', async () => {
    let requested = ''
    const quote = await fetchStockQuote('asp', async (input) => {
      requested = String(input)
      return new Response(
        JSON.stringify({ symbol: 'ASP', price: 12_250, time: 1_795_744_800 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    })
    expect(requested).toBe('/api/stock?symbol=ASP')
    expect(quote.market).toBe(12_250)
    expect(quote.source).toBe('dnse')
  })

  it('rejects HTTP errors so the caller can fall back to demo prices', async () => {
    await expect(
      fetchStockQuote('ASP', async () => new Response('nope', { status: 502 })),
    ).rejects.toThrow('stock-502')
  })

  it('rejects malformed JSON responses', async () => {
    await expect(
      fetchStockQuote('ASP', async () => new Response('not json', { status: 200 })),
    ).rejects.toThrow()
  })

  it('rejects a symbol before making a request', async () => {
    await expect(fetchStockQuote('A B')).rejects.toThrow('invalid-symbol')
  })
})
