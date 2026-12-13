import { describe, expect, it } from 'vitest'
import {
  DEFAULT_RETURNS,
  badCaseDrawdown,
  clampShare,
  classifyRisk,
  computePlannerResult,
  contributionNeeded,
  defaultPlannerConfig,
  equivalentToday,
  expectedReturn,
  fullAllocation,
  ledgerAllocation,
  maxShare,
  nominalTarget,
  normalizeAllocation,
  normalizeReturns,
  portfolioVolatility,
  projectedNav,
  projectionSeries,
  requiredReturn,
  scenarioSeries,
  scenarioReturns,
} from '../src/domain/planner'
import type { Asset, PlannerConfig } from '../src/domain/types'

const config = (overrides: Partial<PlannerConfig> = {}): PlannerConfig => ({
  ...defaultPlannerConfig([]),
  ...overrides,
})

const asset = (overrides: Partial<Asset> = {}): Asset => ({
  id: crypto.randomUUID(),
  name: 'Cash',
  group: 'cash',
  value: 100_000_000,
  archived: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

describe('target conversion', () => {
  it('keeps the entered target when inflation is zero', () => {
    const value = config({ targetNav: 5_000_000_000, inflationRate: 0, years: 5 })
    expect(nominalTarget(value)).toBe(5_000_000_000)
    expect(equivalentToday(value)).toBe(5_000_000_000)
  })

  it('grows a purchasing-power target by inflation', () => {
    const value = config({
      targetNav: 5_000_000_000,
      targetMode: 'real',
      inflationRate: 0.05,
      years: 5,
    })
    expect(nominalTarget(value)).toBeCloseTo(6_381_407_812.5, 0)
    expect(equivalentToday(value)).toBeCloseTo(5_000_000_000, 0)
  })

  it('leaves a nominal target unchanged', () => {
    const value = config({
      targetNav: 5_000_000_000,
      targetMode: 'nominal',
      inflationRate: 0.05,
      years: 5,
    })
    expect(nominalTarget(value)).toBe(5_000_000_000)
    expect(equivalentToday(value)).toBeCloseTo(5_000_000_000 / 1.2762815625, 0)
  })
})

describe('allocation', () => {
  it('derives shares from active assets, including other', () => {
    const allocation = ledgerAllocation([
      asset({ group: 'cash', value: 100_000_000 }),
      asset({ group: 'stocks', value: 300_000_000 }),
      asset({ group: 'other', value: 100_000_000 }),
      asset({ group: 'gold', value: 500_000_000, archived: true }),
    ])
    expect(allocation.cash).toBeCloseTo(0.2, 10)
    expect(allocation.stocks).toBeCloseTo(0.6, 10)
    expect(allocation.other).toBeCloseTo(0.2, 10)
  })

  it('keeps other as an explicit slider value', () => {
    const check = fullAllocation({
      gold: 0.1,
      cash: 0.1,
      savings: 0.1,
      stocks: 0.1,
      realEstate: 0.1,
      other: 0.4,
    })
    expect(check.ok).toBe(true)
    if (!check.ok) return
    expect(check.weights.other).toBeCloseTo(0.4, 10)
    expect(check.total).toBeCloseTo(0.9, 10)
    expect(check.unallocated).toBeCloseTo(0.1, 10)
  })

  it('rejects shares summing above 100%', () => {
    const check = fullAllocation({
      gold: 0.2,
      cash: 0.2,
      savings: 0.2,
      stocks: 0.2,
      realEstate: 0.2,
      other: 0.2,
    })
    expect(check.ok).toBe(false)
    if (!check.ok) expect(check.reason).toBe('exceeds')
  })

  it('fills the old automatic Other share from legacy records', () => {
    const allocation = normalizeAllocation({
      gold: 0.1,
      cash: 0.2,
      savings: 0.2,
      stocks: 0.3,
      realEstate: 0.1,
    })
    expect(allocation.other).toBeCloseTo(0.1, 10)
  })

  it('caps each share at the remaining headroom', () => {
    const allocation = {
      gold: 0.1,
      cash: 0.1,
      savings: 0.1,
      stocks: 0.1,
      realEstate: 0.1,
      other: 0.1,
    }
    expect(maxShare(allocation, 'stocks')).toBeCloseTo(0.5, 10)
    expect(clampShare(allocation, 'stocks', 1)).toBeCloseTo(0.5, 10)
    expect(clampShare(allocation, 'stocks', 0.2)).toBeCloseTo(0.2, 10)
  })

  it('locks increases once the total reaches 100%', () => {
    const allocation = {
      gold: 0,
      cash: 1,
      savings: 0,
      stocks: 0,
      realEstate: 0,
      other: 0,
    }
    expect(maxShare(allocation, 'stocks')).toBe(0)
    expect(clampShare(allocation, 'stocks', 0.4)).toBe(0)
    expect(clampShare(allocation, 'cash', 0.6)).toBeCloseTo(0.6, 10)
  })
})

describe('risk profile', () => {
  it('rates a return above the allocation expectation as risky', () => {
    expect(classifyRisk(0.12, 0.09)).toBe('risky')
    expect(classifyRisk(0.096, 0.09)).toBe('risky')
  })

  it('rates a return in line with the allocation expectation as neutral', () => {
    expect(classifyRisk(0.09, 0.09)).toBe('neutral')
    expect(classifyRisk(0.085, 0.09)).toBe('neutral')
  })

  it('returns null when the desired return is not entered', () => {
    expect(classifyRisk(null, 0.09)).toBeNull()
  })
})

describe('returns', () => {
  it('computes the weighted expected return', () => {
    const weights = fullAllocation({
      gold: 0.2,
      cash: 0.1,
      savings: 0.2,
      stocks: 0.3,
      realEstate: 0.1,
      other: 0.1,
    })
    expect(weights.ok).toBe(true)
    if (!weights.ok) return
    expect(expectedReturn(weights.weights, DEFAULT_RETURNS.base)).toBeCloseTo(0.063, 10)
  })

  it('finds the required return without contributions', () => {
    expect(requiredReturn(1_000_000_000, 5_000_000_000, 5, 0)).toBeCloseTo(0.37973, 4)
  })

  it('finds the required return for a purchasing-power target', () => {
    const value = config({
      targetNav: 5_000_000_000,
      targetMode: 'real',
      inflationRate: 0.05,
      years: 5,
    })
    expect(requiredReturn(1_000_000_000, nominalTarget(value), 5, 0)).toBeCloseTo(
      0.4488,
      3,
    )
  })

  it('returns a negative rate when the target is below current NAV', () => {
    const rate = requiredReturn(2_000_000_000, 1_000_000_000, 5, 0)
    expect(rate).not.toBeNull()
    expect(rate!).toBeLessThan(0)
    expect(rate!).toBeCloseTo(-0.12945, 4)
  })

  it('solves the required return when contributions are present', () => {
    const current = 1_000_000_000
    const target = 6_000_000_000
    const contribution = 10_000_000
    const rate = requiredReturn(current, target, 5, contribution)
    expect(rate).not.toBeNull()
    const value = projectedNav(current, rate!, 5, contribution)
    expect(value).not.toBeNull()
    expect(Math.abs(value! - target)).toBeLessThan(2)
  })

  it('returns null when current NAV is zero', () => {
    expect(requiredReturn(0, 5_000_000_000, 5, 0)).toBeNull()
  })
})

describe('projection', () => {
  it('handles a zero monthly rate', () => {
    expect(projectedNav(100_000_000, 0, 1, 1_000_000)).toBe(112_000_000)
  })

  it('compounds the portfolio and contributions', () => {
    expect(projectedNav(1_000_000_000, 0.09, 5, 0)).toBeCloseTo(1_538_623_955, -1)
  })

  it('returns a yearly series starting at the current NAV', () => {
    const series = projectionSeries(1_000_000_000, 0.09, 5, 0)
    expect(series).toHaveLength(6)
    expect(series[0]).toEqual({ year: 0, value: 1_000_000_000 })
    expect(series[5].year).toBe(5)
  })

  it('computes three scenario series for the chart', () => {
    const value = config({
      allocation: { gold: 0, cash: 0, savings: 0, stocks: 1, realEstate: 0, other: 0 },
    })
    for (const scenario of ['bear', 'base', 'bull'] as const) {
      const series = scenarioSeries(value, 1_000_000_000, scenario)
      expect(series).toHaveLength(6)
      expect(series[0].value).toBe(1_000_000_000)
    }
    expect(scenarioSeries(value, 1_000_000_000, 'bull')[5].value).toBeGreaterThan(
      scenarioSeries(value, 1_000_000_000, 'bear')[5].value,
    )
  })
})

describe('contribution needed', () => {
  it('matches the worked check with 9% and a purchasing-power target', () => {
    const contribution = contributionNeeded(1_000_000_000, 0.09, 5, 6_381_407_815)
    expect(contribution).not.toBeNull()
    expect(Math.abs(contribution! - 64_800_000)).toBeLessThanOrEqual(1_000_000)
    expect(contribution! % 1000).toBe(0)
  })

  it('matches the worked check with 8% and a nominal target', () => {
    const contribution = contributionNeeded(1_000_000_000, 0.08, 5, 5_000_000_000)
    expect(contribution).not.toBeNull()
    expect(Math.abs(contribution! - 48_400_000)).toBeLessThanOrEqual(1_000_000)
  })

  it('handles a zero monthly rate', () => {
    expect(contributionNeeded(100_000_000, 0, 5, 160_000_000)).toBe(1_000_000)
  })
})

describe('risk', () => {
  const weights = (stocks: number, gold: number) => ({
    gold,
    cash: 0,
    savings: 0,
    stocks,
    realEstate: 0,
    other: 0,
  })

  const volatility = {
    gold: 0.18,
    cash: 0,
    savings: 0,
    stocks: 0.25,
    realEstate: 0.1,
    other: 0.06,
  }

  it('returns the stock volatility for a 100% stock portfolio', () => {
    expect(portfolioVolatility(weights(1, 0), volatility, 0.5)).toBeCloseTo(0.25, 10)
  })

  it('matches the perfect-correlation case', () => {
    expect(portfolioVolatility(weights(0.5, 0.5), volatility, 1)).toBeCloseTo(0.215, 10)
  })

  it('matches the zero-correlation case', () => {
    expect(portfolioVolatility(weights(0.5, 0.5), volatility, 0)).toBeCloseTo(0.154, 3)
  })

  it('estimates a positive 1.65-sigma fall', () => {
    expect(badCaseDrawdown(weights(1, 0), volatility)).toBeCloseTo(0.4125, 10)
    expect(badCaseDrawdown(weights(0, 0), volatility)).toBe(0)
  })
})

describe('scenario returns', () => {
  it('returns a fresh copy of the selected scenario defaults', () => {
    const returns = scenarioReturns('bull')
    expect(returns).toEqual(DEFAULT_RETURNS.bull)
    returns.stocks = 0
    expect(DEFAULT_RETURNS.bull.stocks).toBe(0.14)
  })

  it('normalizes per-group returns and fills missing groups from the base case', () => {
    const returns = normalizeReturns({ stocks: 0.2, cash: Number.NaN })
    expect(returns.stocks).toBeCloseTo(0.2, 10)
    expect(returns.cash).toBe(0)
    expect(returns.savings).toBeCloseTo(DEFAULT_RETURNS.base.savings, 10)
  })

  it('clamps per-group returns to a calculable range', () => {
    const returns = normalizeReturns({ stocks: 5, cash: -5 })
    expect(returns.stocks).toBe(1)
    expect(returns.cash).toBe(0)
  })
})

describe('planner result', () => {
  it('reports met when the projection reaches the target', () => {
    const value = config({
      targetNav: 1_500_000_000,
      targetMode: 'nominal',
      years: 5,
      inflationRate: 0,
      allocation: { gold: 0, cash: 0, savings: 0, stocks: 1, realEstate: 0, other: 0 },
      returns: { ...DEFAULT_RETURNS.base, stocks: 0.2 },
    })
    const result = computePlannerResult(value, 1_000_000_000)
    expect(result.status).toBe('met')
    expect(result.gap).not.toBeNull()
    expect(result.gap!).toBeGreaterThanOrEqual(0)
    expect(result.contributionNeeded).toBeNull()
  })

  it('reports not met and a monthly contribution when the target is missed', () => {
    const value = config({
      targetNav: 5_000_000_000,
      targetMode: 'nominal',
      years: 5,
      inflationRate: 0,
      allocation: { gold: 0, cash: 0, savings: 0, stocks: 1, realEstate: 0, other: 0 },
      returns: { ...DEFAULT_RETURNS.base, stocks: 0.09 },
    })
    const result = computePlannerResult(value, 1_000_000_000)
    expect(result.status).toBe('not-met')
    expect(result.gap!).toBeLessThan(0)
    expect(result.contributionNeeded).not.toBeNull()
  })

  it('rates the scenario against the desired return', () => {
    const value = config({
      targetNav: 5_000_000_000,
      targetMode: 'nominal',
      years: 5,
      inflationRate: 0,
      allocation: { gold: 0, cash: 0, savings: 0, stocks: 1, realEstate: 0, other: 0 },
      desiredReturn: 0.15,
      returns: { ...DEFAULT_RETURNS.base, stocks: 0.09 },
    })
    const result = computePlannerResult(value, 1_000_000_000)
    expect(result.riskProfile).toBe('risky')
    expect(result.desiredReturn).toBe(0.15)
  })

  it('reports insufficient data when current NAV is zero', () => {
    const result = computePlannerResult(config(), 0)
    expect(result.status).toBe('insufficient')
    expect(result.projectedNav).toBeNull()
  })
})
