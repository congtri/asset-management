import { describe, expect, it } from 'vitest'
import { calculatePortfolioRisk, stressTestPortfolio } from '../src/domain/portfolioRisk'
import type { Asset, Liability } from '../src/domain/types'

const asset = (overrides: Partial<Asset> = {}): Asset => ({
  id: crypto.randomUUID(),
  name: 'FPT',
  group: 'stocks',
  value: 40_000,
  archived: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const liability: Liability = {
  id: 'debt',
  name: 'Debt',
  term: 'shortTerm',
  amount: 10_000,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

describe('calculatePortfolioRisk', () => {
  it('aggregates ticker and sector exposure against net worth', () => {
    const summary = calculatePortfolioRisk(
      [
        asset({ id: 'a', symbol: 'FPT', sector: 'Technology', value: 40_000 }),
        asset({ id: 'b', symbol: 'FPT', sector: 'Technology', value: 10_000 }),
        asset({ id: 'c', symbol: 'VCB', sector: 'Banking', value: 50_000 }),
        asset({ id: 'd', symbol: 'OLD', archived: true, value: 100_000 }),
        asset({ id: 'e', group: 'cash', value: 10_000 }),
      ],
      [liability],
    )

    expect(summary).toMatchObject({
      totalAssets: 110_000,
      totalLiabilities: 10_000,
      netWorth: 100_000,
      stockValue: 100_000,
      stockShareOfNetWorth: 1,
    })
    expect(summary.tickers.map(({ label, value }) => [label, value])).toEqual([
      ['FPT', 50_000],
      ['VCB', 50_000],
    ])
    expect(summary.sectors.map(({ label, shareOfStocks }) => [label, shareOfStocks])).toEqual([
      ['Banking', 0.5],
      ['Technology', 0.5],
    ])
  })

  it('labels holdings with no sector and handles non-positive net worth', () => {
    const summary = calculatePortfolioRisk([asset({ sector: undefined })], [
      { ...liability, amount: 50_000 },
    ])
    expect(summary.sectors[0]?.label).toBe('Unclassified')
    expect(summary.stockShareOfNetWorth).toBeNull()
    expect(summary.tickers[0]?.shareOfNetWorth).toBeNull()
  })
})

describe('stressTestPortfolio', () => {
  it('calculates shock impact on stock value and net worth', () => {
    const summary = calculatePortfolioRisk(
      [asset({ value: 100_000 }), asset({ group: 'cash', value: 50_000 })],
      [liability],
    )
    expect(stressTestPortfolio(summary, -20)).toEqual({
      impact: -20_000,
      projectedStockValue: 80_000,
      projectedNetWorth: 120_000,
    })
  })

  it('floors stock value at zero when a price drop exceeds 100%', () => {
    const summary = calculatePortfolioRisk([asset({ value: 100_000 })], [])
    expect(stressTestPortfolio(summary, -300)).toEqual({
      impact: -100_000,
      projectedStockValue: 0,
      projectedNetWorth: 0,
    })
  })

  it('rejects price changes outside the supported range', () => {
    const summary = calculatePortfolioRisk([], [])
    expect(() => stressTestPortfolio(summary, -301)).toThrow(RangeError)
    expect(() => stressTestPortfolio(summary, 301)).toThrow(RangeError)
  })
})
