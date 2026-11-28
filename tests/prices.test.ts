import { describe, expect, it } from 'vitest'
import {
  assetUnitPrice,
  dummyQuote,
  goldUnitPrice,
  priceAsset,
  quoteId,
} from '../src/domain/prices'

const at = new Date('2026-11-27T10:00:00.000Z')

describe('dummyQuote', () => {
  it('is deterministic inside a five-minute bucket', () => {
    const first = dummyQuote('stock', 'FPT', at)
    const second = dummyQuote('stock', 'FPT', new Date(at.getTime() + 60_000))
    expect(second.market).toBe(first.market)
  })

  it('changes across buckets', () => {
    const first = dummyQuote('stock', 'FPT', at)
    const later = dummyQuote('stock', 'FPT', new Date(at.getTime() + 6 * 60_000))
    expect(later.market).not.toBe(first.market)
  })

  it('uppercases the symbol', () => {
    expect(dummyQuote('stock', 'fpt', at).symbol).toBe('FPT')
  })

  it('uses a buy-back discount for gold', () => {
    const quote = dummyQuote('gold', 'SJC', at)
    expect(quote.buyBack).toBeLessThan(quote.market)
  })

  it('uses the market price as buy-back for stocks', () => {
    const quote = dummyQuote('stock', 'VCB', at)
    expect(quote.buyBack).toBe(quote.market)
  })

  it('keeps an unknown stock price stable', () => {
    const first = dummyQuote('stock', 'XYZ', at)
    const second = dummyQuote('stock', 'XYZ', new Date(at.getTime() + 30_000))
    expect(second.market).toBe(first.market)
    expect(first.market).toBeGreaterThan(0)
  })

  it('returns a VND quote with a timestamp', () => {
    const quote = dummyQuote('gold', 'SJC', at)
    expect(quote.currency).toBe('VND')
    expect(quote.fetchedAt).toBe(at.toISOString())
    expect(quote.source).toBe('dummy')
  })
})

describe('quote helpers', () => {
  it('builds a stable quote id', () => {
    expect(quoteId('gold', 'SJC')).toBe('gold:SJC')
  })

  it('selects the gold unit price by basis', () => {
    const quote = dummyQuote('gold', 'SJC', at)
    expect(goldUnitPrice(quote, 'buyBack')).toBe(quote.buyBack)
    expect(goldUnitPrice(quote, 'market')).toBe(quote.market)
  })

  it('uses the market price for stocks regardless of basis', () => {
    const quote = dummyQuote('stock', 'FPT', at)
    expect(assetUnitPrice({ priceKind: 'stock' }, quote, 'buyBack')).toBe(quote.market)
  })

  it('prices an asset from quantity and unit price', () => {
    const quote = dummyQuote('gold', 'SJC', at)
    expect(priceAsset({ quantity: 2, priceKind: 'gold' }, quote, 'buyBack')).toBe(
      quote.buyBack * 2,
    )
  })

  it('returns zero for an asset without quantity', () => {
    const quote = dummyQuote('stock', 'FPT', at)
    expect(priceAsset({ priceKind: 'stock' }, quote, 'market')).toBe(0)
  })
})
