import { describe, expect, it } from 'vitest'
import {
  annualToMonthly,
  baselineTotals,
  buildPortfolioBaseline,
  contributionForMonth,
  defaultObjective,
  investableValueAtHorizon,
  monthlyToAnnual,
  nominalTargetNav,
  planningHorizon,
  requiredReturn,
  totalContributions,
  updateBaselineGroupPolicy,
} from '../src/domain/portfolioPlanning'
import type { Asset, Liability, PlanningObjective } from '../src/domain/types'

const now = '2026-01-01T00:00:00.000Z'

function asset(overrides: Partial<Asset> = {}): Asset {
  return {
    id: crypto.randomUUID(),
    name: 'Cash',
    group: 'cash',
    value: 100_000_000,
    archived: false,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function liability(amount = 100_000_000): Liability {
  return {
    id: crypto.randomUUID(),
    name: 'Loan',
    term: 'longTerm',
    amount,
    createdAt: now,
    updatedAt: now,
  }
}

function objective(overrides: Partial<PlanningObjective> = {}): PlanningObjective {
  return {
    targetNav: 2_000_000_000,
    targetDate: '2036-01-01',
    targetType: 'nominal',
    inflationRate: 0,
    monthlyContribution: 0,
    contributionGrowthRate: 0,
    contributionTiming: 'end_of_month',
    ...overrides,
  }
}

function baseline() {
  return buildPortfolioBaseline({
    planId: 'plan-1',
    capturedAt: now,
    assets: [
      asset({ group: 'cash', value: 100_000_000 }),
      asset({ group: 'stocks', value: 50_000_000 }),
      asset({ group: 'realEstate', value: 1_000_000_000 }),
      asset({ group: 'cash', value: 999_000_000, archived: true }),
    ],
    liabilities: [liability()],
  })
}

describe('baseline capture', () => {
  it('ignores archived assets and separates investable value', () => {
    const result = baseline()
    expect(result.assets).toHaveLength(3)
    expect(result.totals.totalAssets).toBe(1_150_000_000)
    expect(result.totals.totalLiabilities).toBe(100_000_000)
    expect(result.totals.totalNav).toBe(1_050_000_000)
    expect(result.totals.investableAssetValue).toBe(150_000_000)
    expect(result.totals.nonInvestableAssetValue).toBe(1_000_000_000)
    expect(result.totals.liquidAssetValue).toBe(150_000_000)
  })

  it('stores immutable copies separate from live assets', () => {
    const source = asset({ name: 'Live cash', group: 'cash', value: 10 })
    const result = buildPortfolioBaseline({
      planId: 'plan',
      capturedAt: now,
      assets: [source],
      liabilities: [],
    })
    source.value = 20
    source.name = 'Changed'
    expect(result.assets[0]?.value).toBe(10)
    expect(result.assets[0]?.name).toBe('Live cash')
  })

  it('recomputes totals from policy changes', () => {
    const total = baselineTotals(
      [
        {
          assetId: 'a',
          name: 'Cash',
          group: 'cash',
          value: 100,
          archived: false,
          investable: true,
          liquidity: 'high',
        },
        {
          assetId: 'b',
          name: 'Property',
          group: 'realEstate',
          value: 900,
          archived: false,
          investable: false,
          liquidity: 'low',
        },
      ],
      [],
    )
    expect(total.investableAssetValue).toBe(100)
    expect(total.nonInvestableAssetValue).toBe(900)
    expect(total.liquidAssetValue).toBe(100)
  })

  it('applies a group policy to every holding in the group', () => {
    const result = buildPortfolioBaseline({
      planId: 'plan',
      capturedAt: now,
      assets: [
        asset({ name: 'Stock A', group: 'stocks', value: 100 }),
        asset({ name: 'Stock B', group: 'stocks', value: 200 }),
        asset({ name: 'Gold ring', group: 'gold', value: 300 }),
      ],
      liabilities: [],
    })

    const next = updateBaselineGroupPolicy(result, 'stocks', {
      investable: false,
      liquidity: 'low',
    })

    const stocks = next.assets.filter((entry) => entry.group === 'stocks')
    expect(stocks).toHaveLength(2)
    expect(stocks.every((entry) => !entry.investable && entry.liquidity === 'low')).toBe(true)
    const gold = next.assets.find((entry) => entry.group === 'gold')
    expect(gold?.investable).toBe(true)
    expect(next.totals.investableAssetValue).toBe(300)
    expect(next.totals.liquidAssetValue).toBe(0)
  })
})

describe('defaults', () => {
  it('starts with a five percent inflation assumption', () => {
    expect(defaultObjective().inflationRate).toBe(0.05)
  })
})

describe('horizon and target', () => {
  it('rounds to whole months and derives years', () => {
    const horizon = planningHorizon(now, '2036-01-01')
    expect(horizon).not.toBeNull()
    expect(horizon?.months).toBe(120)
    expect(horizon?.years).toBe(10)
  })

  it('rejects a target date on or before the baseline date', () => {
    expect(planningHorizon(now, '2025-12-31')).toBeNull()
  })

  it('converts a real target to nominal', () => {
    const horizon = planningHorizon(now, '2036-01-01')
    if (!horizon) throw new Error('expected horizon')
    const nominal = nominalTargetNav(
      objective({ targetNav: 1_000_000_000, targetType: 'real', inflationRate: 0.05 }),
      horizon,
    )
    expect(nominal).toBeCloseTo(1_628_894_627, 0)
  })
})

describe('contributions', () => {
  it('applies annual growth smoothly per month', () => {
    const one = contributionForMonth(
      objective({ monthlyContribution: 1_000_000, contributionGrowthRate: 0.12 }),
      1,
    )
    const thirteen = contributionForMonth(
      objective({ monthlyContribution: 1_000_000, contributionGrowthRate: 0.12 }),
      13,
    )
    expect(one).toBeCloseTo(1_000_000, 6)
    expect(thirteen).toBeCloseTo(1_120_000, 0)
  })

  it('sums contributions over the horizon', () => {
    expect(
      totalContributions(objective({ monthlyContribution: 1_000 }), 12),
    ).toBe(12_000)
  })

  it('projects a zero return without compounding', () => {
    expect(
      investableValueAtHorizon(1_000, 0, objective({ monthlyContribution: 100 }), 12),
    ).toBe(2_200)
  })

  it('adds contributions before or after the monthly return', () => {
    const end = investableValueAtHorizon(
      1_000,
      0.01,
      objective({ monthlyContribution: 100, contributionTiming: 'end_of_month' }),
      1,
    )
    const beginning = investableValueAtHorizon(
      1_000,
      0.01,
      objective({ monthlyContribution: 100, contributionTiming: 'beginning_of_month' }),
      1,
    )
    expect(end).toBeCloseTo(1_110, 6)
    expect(beginning).toBeCloseTo(1_111, 6)
  })
})

describe('required return', () => {
  it('uses the investable portfolio as the base', () => {
    const result = requiredReturn(baseline(), objective())
    expect(result.reason).toBe('ok')
    expect(result.requiredInvestableTarget).toBe(1_100_000_000)
    expect(result.requiredAnnualReturn).toBeCloseTo(
      (1_100_000_000 / 150_000_000) ** (1 / 10) - 1,
      10,
    )
  })

  it('handles a target already covered by the non-investable position', () => {
    const result = requiredReturn(baseline(), objective({ targetNav: 800_000_000 }))
    expect(result.reason).toBe('target-covered')
    expect(result.requiredAnnualReturn).toBeNull()
  })

  it('reports when there are no investable assets', () => {
    const result = buildPortfolioBaseline({
      planId: 'p',
      capturedAt: now,
      assets: [asset({ group: 'realEstate', value: 1_000_000_000 })],
      liabilities: [],
    })
    const required = requiredReturn(result, objective({ targetNav: 2_000_000_000 }))
    expect(required.reason).toBe('no-investable-assets')
  })

  it('solves a monthly return with end-of-month contributions', () => {
    const target = objective({
      targetNav: 1_500_000_000,
      monthlyContribution: 2_000_000,
    })
    const result = requiredReturn(baseline(), target)
    expect(result.reason).toBe('ok')
    expect(result.requiredMonthlyReturn).not.toBeNull()
    const projected = investableValueAtHorizon(
      150_000_000,
      result.requiredMonthlyReturn ?? 0,
      target,
      result.months,
    )
    expect(projected).toBeCloseTo(1_500_000_000 - 900_000_000, 0)
  })

  it('solves a monthly return with beginning-of-month contributions', () => {
    const target = objective({
      targetNav: 1_500_000_000,
      monthlyContribution: 2_000_000,
      contributionTiming: 'beginning_of_month',
    })
    const result = requiredReturn(baseline(), target)
    expect(result.reason).toBe('ok')
    const projected = investableValueAtHorizon(
      150_000_000,
      result.requiredMonthlyReturn ?? 0,
      target,
      result.months,
    )
    expect(projected).toBeCloseTo(1_500_000_000 - 900_000_000, 0)
  })

  it('converts between monthly and annual effective rates', () => {
    const annual = 0.12
    expect(monthlyToAnnual(annualToMonthly(annual))).toBeCloseTo(annual, 12)
  })

  it('rejects an invalid target date', () => {
    expect(requiredReturn(baseline(), objective({ targetDate: '2020-01-01' })).reason).toBe(
      'horizon-invalid',
    )
  })
})
