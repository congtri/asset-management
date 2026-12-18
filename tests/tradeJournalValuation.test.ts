import { describe, expect, it } from 'vitest'
import {
  provisionalPnlOf,
  stockMarketPrices,
} from '../src/domain/tradeJournalValuation'
import type { Asset, StockTradeFill } from '../src/domain/types'

function stockAsset(overrides: Partial<Asset> = {}): Asset {
  return {
    id: 'stock-1',
    name: 'FPT',
    group: 'stocks',
    value: 1_200_000,
    quantity: 10,
    unit: 'share',
    unitPrice: 120_000,
    buyPrice: 100_000,
    buyTotal: 1_001_500,
    priceKind: 'stock',
    symbol: 'fpt',
    archived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function fill(overrides: Partial<StockTradeFill> = {}): StockTradeFill {
  return {
    id: 'fill-1',
    assetId: 'stock-1',
    symbol: 'FPT',
    date: '2026-01-02',
    side: 'buy',
    quantity: 10,
    price: 100_000,
    grossAmount: 1_000_000,
    fees: 1_500,
    taxes: 0,
    positionQuantityAfter: 10,
    positionCostAfter: 1_001_500,
    createdAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

describe('stockMarketPrices', () => {
  it('maps active stock symbols to their latest market price', () => {
    const prices = stockMarketPrices([
      stockAsset(),
      stockAsset({
        id: 'stock-2',
        symbol: 'VNM',
        unitPrice: undefined,
        value: 680_000,
        quantity: 10,
      }),
      stockAsset({ id: 'archived', symbol: 'OLD', archived: true }),
      stockAsset({ id: 'gold', symbol: 'SJC', group: 'gold' }),
      stockAsset({ id: 'empty', symbol: 'EMPTY', quantity: 0 }),
    ])

    expect([...prices.entries()]).toEqual([
      ['FPT', 120_000],
      ['VNM', 68_000],
    ])
  })

  it('prefers the most recently updated holding when a symbol is duplicated', () => {
    const prices = stockMarketPrices([
      stockAsset({ id: 'older', unitPrice: 100_000, updatedAt: '2026-01-01T00:00:00.000Z' }),
      stockAsset({ id: 'newer', unitPrice: 125_000, updatedAt: '2026-01-03T00:00:00.000Z' }),
    ])

    expect(prices.get('FPT')).toBe(125_000)
  })
})

describe('provisionalPnlOf', () => {
  it('values a buy at market price and deducts buy fees and taxes', () => {
    const result = provisionalPnlOf(fill({ fees: 1_500, taxes: 200 }), 120_000)
    expect(result).toBe(198_300)
  })

  it('supports a loss when the market price is below cost', () => {
    expect(provisionalPnlOf(fill(), 90_000)).toBe(-101_500)
  })

  it('returns null for sells and missing market prices', () => {
    expect(provisionalPnlOf(fill({ side: 'sell' }), 120_000)).toBeNull()
    expect(provisionalPnlOf(fill(), undefined)).toBeNull()
  })
})
