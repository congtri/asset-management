import { describe, expect, it } from 'vitest'
import { buildPortfolioBaseline, defaultAdvancedAssumptions, defaultGroupAssumptions } from '../src/domain/portfolioPlanning'
import { simulateScenario } from '../src/domain/portfolioSimulation'
import { runMonteCarlo } from '../src/domain/portfolioMonteCarlo'
import { backtestAllocation } from '../src/domain/portfolioBacktest'
import { riskContributions } from '../src/domain/portfolioAllocation'
import { buildRebalancePlan, stockLevelAllocation } from '../src/domain/portfolioRebalancing'
import type {
  Asset,
  AssetGroupAssumption,
  CorrelationAssumption,
  HistoricalReturnRow,
  Liability,
  PlanningObjective,
} from '../src/domain/types'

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
    id: 'loan',
    name: 'Loan',
    term: 'longTerm',
    amount,
    createdAt: now,
    updatedAt: now,
  }
}

const baseline = buildPortfolioBaseline({
  planId: 'plan',
  capturedAt: now,
  assets: [
    asset({ group: 'cash', value: 100_000_000 }),
    asset({ group: 'stocks', value: 50_000_000, symbol: 'FPT' }),
    asset({ group: 'realEstate', value: 1_000_000_000 }),
  ],
  liabilities: [liability()],
})

const objective: PlanningObjective = {
  targetNav: 1_500_000_000,
  targetDate: '2036-01-01',
  targetType: 'nominal',
  inflationRate: 0,
  monthlyContribution: 0,
  contributionGrowthRate: 0,
  contributionTiming: 'end_of_month',
}

function assumptions(): AssetGroupAssumption[] {
  return defaultGroupAssumptions().map((entry) => {
    if (entry.group === 'cash') {
      return { ...entry, expectedAnnualReturn: 0.03, annualVolatility: 0.02 }
    }
    if (entry.group === 'stocks') {
      return { ...entry, expectedAnnualReturn: 0.1, annualVolatility: 0.2 }
    }
    return entry
  })
}

const correlations: CorrelationAssumption[] = [
  { groupA: 'cash', groupB: 'stocks', correlation: 0.2 },
]

describe('advanced projection dynamics', () => {
  it('grows non-investable values and amortizes liabilities', () => {
    const advanced = {
      ...defaultAdvancedAssumptions(),
      nonInvestableGrowth: { realEstate: 0.1 },
      liability: { annualInterestRate: 0.12, monthlyPayment: 10_000_000 },
    }
    const result = simulateScenario({
      baseline,
      objective,
      allocation: { cash: 1 },
      marketReturns: { bull: { cash: 0 }, base: { cash: 0 }, bear: { cash: 0 } },
      market: 'base',
      advanced,
    })
    expect(result.endingNonInvestableValue).toBeGreaterThan(1_000_000_000)
    expect(result.endingLiabilities).toBeLessThan(100_000_000)
    expect(result.totalInterestPaid).toBeGreaterThan(0)
  })

  it('keeps the simple model when advanced inputs are absent', () => {
    const result = simulateScenario({
      baseline,
      objective,
      allocation: { cash: 1 },
      marketReturns: { bull: { cash: 0 }, base: { cash: 0 }, bear: { cash: 0 } },
      market: 'base',
    })
    expect(result.endingNonInvestableValue).toBe(1_000_000_000)
    expect(result.endingLiabilities).toBe(100_000_000)
    expect(result.totalInterestPaid).toBe(0)
  })
})

describe('Monte Carlo simulation', () => {
  it('returns ordered percentiles and a probability in range', () => {
    const result = runMonteCarlo({
      baseline,
      objective,
      allocation: { cash: 0.4, stocks: 0.6 },
      assetGroups: assumptions(),
      correlations,
      advanced: defaultAdvancedAssumptions(),
      trials: 300,
      seed: 42,
    })
    expect(result.status).toBe('ok')
    expect(result.probabilityOfGoal).not.toBeNull()
    expect(result.probabilityOfGoal ?? -1).toBeGreaterThanOrEqual(0)
    expect(result.probabilityOfGoal ?? 2).toBeLessThanOrEqual(1)
    expect(result.finalNav?.p5 ?? 0).toBeLessThanOrEqual(result.finalNav?.p50 ?? 0)
    expect(result.finalNav?.p50 ?? 0).toBeLessThanOrEqual(result.finalNav?.p95 ?? 0)
    expect(result.points.length).toBe(result.months)
    expect(result.maxDrawdown?.worst ?? 0).toBeGreaterThanOrEqual(0)
  })

  it('is reproducible with the same seed', () => {
    const input = {
      baseline,
      objective,
      allocation: { cash: 0.4, stocks: 0.6 },
      assetGroups: assumptions(),
      correlations,
      advanced: defaultAdvancedAssumptions(),
      trials: 200,
      seed: 7,
    }
    const first = runMonteCarlo(input)
    const second = runMonteCarlo(input)
    expect(first.finalNav?.p50).toBe(second.finalNav?.p50)
    expect(first.maxDrawdown?.average).toBe(second.maxDrawdown?.average)
  })

  it('reports missing assumptions instead of inventing them', () => {
    const result = runMonteCarlo({
      baseline,
      objective,
      allocation: { cash: 0.4, stocks: 0.6 },
      assetGroups: assumptions(),
      correlations: [],
      advanced: defaultAdvancedAssumptions(),
      trials: 100,
      seed: 1,
    })
    expect(result.status).toBe('error')
    expect(result.message).toBe('missing-assumptions')
  })

  it('reports an incomplete allocation', () => {
    const result = runMonteCarlo({
      baseline,
      objective,
      allocation: { cash: 0.5 },
      assetGroups: assumptions(),
      correlations,
      advanced: defaultAdvancedAssumptions(),
      trials: 100,
      seed: 1,
    })
    expect(result.status).toBe('incomplete')
    expect(result.message).toBe('allocation-incomplete')
  })
})

describe('risk contribution', () => {
  it('splits risk between equally weighted, uncorrelated groups', () => {
    const entries = assumptions().map((entry) =>
      entry.group === 'cash' || entry.group === 'stocks'
        ? { ...entry, annualVolatility: 0.2 }
        : entry,
    )
    const result = riskContributions(
      { cash: 0.5, stocks: 0.5 },
      entries,
      [{ groupA: 'cash', groupB: 'stocks', correlation: 0 }],
    )
    expect(result).not.toBeNull()
    expect(result?.[0]?.share).toBeCloseTo(0.5, 10)
    expect(result?.[1]?.share).toBeCloseTo(0.5, 10)
    const total = (result ?? []).reduce((sum, entry) => sum + entry.share, 0)
    expect(total).toBeCloseTo(1, 10)
  })

  it('returns null without a covariance matrix', () => {
    expect(
      riskContributions({ cash: 0.5, stocks: 0.5 }, assumptions(), []),
    ).toBeNull()
  })
})

describe('stock-level allocation', () => {
  it('splits the target stocks value by current proportions', () => {
    const result = stockLevelAllocation(baseline, { cash: 0.4, stocks: 0.6 })
    expect(result.currentStocksValue).toBe(50_000_000)
    expect(result.targetStocksValue).toBe(90_000_000)
    expect(result.securities).toHaveLength(1)
    expect(result.securities[0]?.key).toBe('FPT')
    expect(result.securities[0]?.adjustmentValue).toBe(40_000_000)
    expect(result.securities[0]?.action).toBe('buy')
  })
})

describe('tax-aware rebalancing', () => {
  it('estimates tax on sell actions only', () => {
    const plan = buildRebalancePlan({
      baseline,
      allocation: { cash: 0.4, stocks: 0.6 },
      taxRate: 0.1,
    })
    const cash = plan.actions.find((entry) => entry.group === 'cash')
    const stocks = plan.actions.find((entry) => entry.group === 'stocks')
    expect(cash?.estimatedTax).toBeCloseTo(4_000_000, 6)
    expect(cash?.netAdjustmentValue).toBeCloseTo(-44_000_000, 6)
    expect(stocks?.estimatedTax).toBe(0)
    expect(plan.totalEstimatedTax).toBeCloseTo(4_000_000, 6)
  })
})

describe('historical backtest', () => {
  const rows: HistoricalReturnRow[] = [
    { label: '2024', returns: { cash: 0.02, stocks: 0.1 } },
    { label: '2025', returns: { cash: 0.03, stocks: -0.1 } },
  ]

  it('compounds weighted annual returns', () => {
    const result = backtestAllocation({
      allocation: { cash: 0.5, stocks: 0.5 },
      assetGroups: assumptions(),
      historicalReturns: rows,
      startingValue: 100_000_000,
    })
    expect(result.status).toBe('ok')
    expect(result.rows[0]?.portfolioReturn).toBeCloseTo(0.06, 10)
    expect(result.rows[1]?.portfolioReturn).toBeCloseTo(-0.035, 10)
    expect(result.finalValue).toBeCloseTo(100_000_000 * 1.06 * 0.965, 6)
    expect(result.cagr).not.toBeNull()
  })

  it('stops at the first year with missing data', () => {
    const result = backtestAllocation({
      allocation: { cash: 0.5, stocks: 0.5 },
      assetGroups: assumptions(),
      historicalReturns: [
        { label: '2024', returns: { cash: 0.02 } },
        { label: '2025', returns: { cash: 0.03, stocks: 0.1 } },
      ],
      startingValue: 100_000_000,
    })
    expect(result.status).toBe('incomplete')
    expect(result.finalValue).toBeNull()
    expect(result.missing).toContain('stocks')
  })
})
