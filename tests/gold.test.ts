import { describe, expect, it } from 'vitest'
import {
  DEFAULT_GOLD_PRODUCT,
  GoldPriceError,
  fetchGoldQuotes,
  goldPricePerUnit,
  goldProductCategory,
  goldProductCode,
  goldProductLabel,
  goldProductName,
  goldUnitFactor,
  parseGoldPrices,
} from '../src/domain/gold'
import type { Quote } from '../src/domain/types'

const payload = {
  success: true,
  timestamp: 1795829404,
  time: '08:30',
  date: '2026-11-28',
  prices: {
    XAUUSD: {
      name: 'World Gold (XAU/USD)',
      buy: 3650,
      sell: 0,
      currency: 'USD',
    },
    SJL1L10: {
      name: 'SJC 9999',
      buy: 129_500_000,
      sell: 136_000_000,
      currency: 'VND',
    },
    SJ9999: {
      name: 'SJC Ring',
      buy: 130_800_000,
      sell: 135_800_000,
      currency: 'VND',
    },
    DOHNL: {
      name: 'DOJI Hanoi',
      buy: 131_000_000,
      sell: 136_000_000,
      currency: 'VND',
    },
  },
}

function quote(overrides: Partial<Quote> = {}): Quote {
  return {
    id: 'gold:SJL1L10',
    kind: 'gold',
    symbol: 'SJL1L10',
    market: 136_000_000,
    buyBack: 129_500_000,
    currency: 'VND',
    fetchedAt: '2026-11-28T01:30:04.000Z',
    source: 'vang.today',
    ...overrides,
  }
}

describe('gold product mapping', () => {
  it('keeps known API codes', () => {
    expect(goldProductCode('SJL1L10')).toBe('SJL1L10')
    expect(goldProductName('SJL1L10')).toBe('SJC gold bar')
  })

  it('resolves common aliases typed by people', () => {
    expect(goldProductCode('sjc')).toBe('SJL1L10')
    expect(goldProductCode('DOJI')).toBe('DOJINHTV')
    expect(goldProductCode('NHANDOJI')).toBe('DOJINHTV')
    expect(goldProductCode('PNJ')).toBe('PQHNVM')
  })

  it('labels bars and rings in Vietnamese', () => {
    expect(goldProductLabel('SJL1L10', 'vi')).toBe('Vàng miếng SJC')
    expect(goldProductLabel('SJ9999', 'vi')).toBe('Vàng nhẫn SJC')
    expect(goldProductLabel('DOJINHTV', 'vi')).toBe('Nhẫn DOJI')
    expect(goldProductLabel('SJL1L10', 'en')).toBe('SJC gold bar')
    expect(goldProductCategory('SJL1L10')).toBe('bar')
    expect(goldProductCategory('SJ9999')).toBe('ring')
  })

  it('falls back to SJC for an empty symbol', () => {
    expect(goldProductCode(undefined)).toBe(DEFAULT_GOLD_PRODUCT)
    expect(goldProductCode('  ')).toBe(DEFAULT_GOLD_PRODUCT)
  })

  it('keeps an unknown code instead of guessing', () => {
    expect(goldProductCode('LOCAL-SHOP')).toBe('LOCALSHOP')
  })
})

describe('gold unit conversion', () => {
  it('treats tael and luong as the API base unit', () => {
    expect(goldUnitFactor('tael')).toBe(1)
    expect(goldUnitFactor('lượng')).toBe(1)
    expect(goldUnitFactor('cây')).toBe(1)
    expect(goldUnitFactor(undefined)).toBe(1)
  })

  it('converts chi, phan, gram, kg and ounce', () => {
    expect(goldUnitFactor('chỉ')).toBe(0.1)
    expect(goldUnitFactor('phân')).toBe(0.01)
    expect(goldUnitFactor('gram')).toBeCloseTo(1 / 37.5)
    expect(goldUnitFactor('kg')).toBeCloseTo(1000 / 37.5)
    expect(goldUnitFactor('oz')).toBeCloseTo(1 / 1.205653)
  })

  it('prices a chi from a per-tael quote', () => {
    expect(goldPricePerUnit(quote(), 'buyBack', 'chỉ')).toBe(12_950_000)
    expect(goldPricePerUnit(quote(), 'market', 'chỉ')).toBe(13_600_000)
  })

  it('prices a gram from a per-tael quote', () => {
    expect(goldPricePerUnit(quote(), 'market', 'gram')).toBe(3_626_667)
  })
})

describe('parseGoldPrices', () => {
  it('turns VND products into quotes and skips USD products', () => {
    const quotes = parseGoldPrices(payload, new Date('2026-11-28T02:00:00.000Z'))
    expect(quotes.size).toBe(3)
    expect(quotes.has('XAUUSD')).toBe(false)
    expect(quotes.get('SJL1L10')).toMatchObject({
      id: 'gold:SJL1L10',
      kind: 'gold',
      symbol: 'SJL1L10',
      market: 136_000_000,
      buyBack: 129_500_000,
      currency: 'VND',
      source: 'vang.today',
    })
  })

  it('uses the API timestamp for the quote time', () => {
    const quotes = parseGoldPrices(payload)
    expect(quotes.get('SJL1L10')?.fetchedAt).toBe('2026-11-28T01:30:04.000Z')
  })

  it('rejects unsuccessful or malformed payloads', () => {
    expect(() => parseGoldPrices({ success: false })).toThrow(GoldPriceError)
    expect(() => parseGoldPrices(null)).toThrow(GoldPriceError)
    expect(() => parseGoldPrices({ success: true, prices: {} })).toThrow(GoldPriceError)
  })

  it('skips products with zero or missing prices', () => {
    const quotes = parseGoldPrices({
      success: true,
      prices: {
        SJL1L10: { buy: 0, sell: 136_000_000, currency: 'VND' },
        SJ9999: { buy: 130_800_000, sell: 135_800_000, currency: 'VND' },
      },
    })
    expect(quotes.size).toBe(1)
    expect(quotes.has('SJ9999')).toBe(true)
  })
})

describe('fetchGoldQuotes', () => {
  it('requests the vang.today endpoint', async () => {
    let requested: string | undefined
    const quotes = await fetchGoldQuotes(async (input) => {
      requested = String(input)
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    })
    expect(requested).toBe('https://www.vang.today/api/prices')
    expect(quotes.get('SJL1L10')?.buyBack).toBe(129_500_000)
  })

  it('reports network failures', async () => {
    await expect(
      fetchGoldQuotes(async () => {
        throw new Error('offline')
      }),
    ).rejects.toMatchObject({ code: 'network' })
  })

  it('reports non-2xx responses as network failures', async () => {
    await expect(
      fetchGoldQuotes(async () => new Response('nope', { status: 503 })),
    ).rejects.toMatchObject({ code: 'network' })
  })

  it('reports unreadable JSON as invalid', async () => {
    await expect(
      fetchGoldQuotes(async () => new Response('not json', { status: 200 })),
    ).rejects.toMatchObject({ code: 'invalid' })
  })
})
