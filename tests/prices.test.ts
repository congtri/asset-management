import { describe, expect, it } from 'vitest'
import {
  assetUnitPrice,
  dummyQuote,
  goldUnitPrice,
  priceAsset,
  priceableAssetsOf,
  quoteId,
  refreshAssetPrices,
} from '../src/domain/prices'
import type { Asset, Quote } from '../src/domain/types'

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

  describe('refreshAssetPrices', () => {
    const asset = (id: string, priceKind: 'stock' | 'gold', symbol: string): Asset => ({
      id,
      name: symbol,
      group: priceKind === 'stock' ? 'stocks' : 'gold',
      value: 100,
      quantity: 1,
      priceKind,
      symbol,
      archived: false,
      createdAt: '2026-11-27T10:00:00.000Z',
      updatedAt: '2026-11-27T10:00:00.000Z',
    })

    const quote = (kind: 'stock' | 'gold', symbol: string): Quote => ({
      id: `${kind}:${symbol}`,
      kind,
      symbol,
      market: 100,
      buyBack: 100,
      currency: 'VND',
      fetchedAt: at.toISOString(),
      source: kind === 'stock' ? 'dnse' : 'vang.today',
    })

    it('does not apply a quote when stock or gold fetching fails', async () => {
      const applied: string[] = []
      const result = await refreshAssetPrices({
        assets: [asset('stock-1', 'stock', 'FPT'), asset('gold-1', 'gold', 'SJC')],
        fetchGoldQuotes: async () => {
          throw new Error('gold unavailable')
        },
        fetchStockQuote: async () => {
          throw new Error('stock unavailable')
        },
        applyQuote: async (item) => {
          applied.push(item.id)
        },
        goldLabel: (symbol) => symbol ?? '',
      })

      expect(result).toEqual({ updated: 0, failedSymbols: ['FPT', 'SJC'] })
      expect(applied).toEqual([])
    })

    it('applies successful quotes and reports only failed symbols', async () => {
      const applied: string[] = []
      const result = await refreshAssetPrices({
        assets: [asset('stock-1', 'stock', 'FPT'), asset('stock-2', 'stock', 'VCB')],
        fetchGoldQuotes: async () => new Map(),
        fetchStockQuote: async (symbol) => {
          if (symbol === 'VCB') throw new Error('stock unavailable')
          return quote('stock', symbol)
        },
        applyQuote: async (item) => {
          applied.push(item.id)
        },
        goldLabel: (symbol) => symbol ?? '',
      })

      expect(result).toEqual({ updated: 1, failedSymbols: ['VCB'] })
      expect(applied).toEqual(['stock-1'])
    })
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

  it('filters active assets that can be repriced from stock or gold quotes', () => {
    const base: Asset = {
      id: 'asset-1',
      name: 'FPT',
      group: 'stocks',
      value: 100,
      quantity: 10,
      priceKind: 'stock',
      symbol: 'FPT',
      archived: false,
      createdAt: '2026-11-27T10:00:00.000Z',
      updatedAt: '2026-11-27T10:00:00.000Z',
    }
    const assets: Asset[] = [
      base,
      { ...base, id: 'gold', group: 'gold', priceKind: 'gold', symbol: 'SJC' },
      { ...base, id: 'cash', group: 'cash', priceKind: undefined, symbol: undefined },
      { ...base, id: 'archived', archived: true },
      { ...base, id: 'empty', quantity: 0 },
      { ...base, id: 'no-symbol', symbol: '   ' },
    ]

    expect(priceableAssetsOf(assets).map((asset) => asset.id)).toEqual([
      'asset-1',
      'gold',
    ])
  })
})
