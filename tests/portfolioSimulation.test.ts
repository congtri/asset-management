import { describe, expect, it } from 'vitest'
import { buildPortfolioBaseline, defaultGroupAssumptions } from '../src/domain/portfolioPlanning'
import {
  calculateScenarioResult,
  simulateScenario,
} from '../src/domain/portfolioSimulation'
import type {
  Asset,
  AssetGroupAssumption,
  Liability,
  MarketReturns,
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

function liability(): Liability {
  return {
    id: 'loan',
    name: 'Loan',
    term: 'longTerm',
    amount: 100_000_000,
    createdAt: now,
    updatedAt: now,
  }
}

const baseline = buildPortfolioBaseline({
  planId: 'plan',
  capturedAt: now,
  assets: [
    asset({ group: 'cash', value: 100_000_000 }),
    asset({ group: 'realEstate', value: 1_000_000_000 }),
  ],
  liabilities: [liability()],
})

function objective(overrides: Partial<PlanningObjective> = {}): PlanningObjective {
  return {
    targetNav: 1_500_000_000,
    targetDate: '2036-01-01',
    targetType: 'nominal',
    inflationRate: 0,
    monthlyContribution: 0,
    contributionGrowthRate: 0,
    contributionTiming: 'end_of_month',
    ...overrides,
  }
}

function assumptions(overrides: Partial<AssetGroupAssumption> = {}): AssetGroupAssumption[] {
  return defaultGroupAssumptions().map((entry) => {
    if (entry.group === 'cash') {
      return {
        ...entry,
        expectedAnnualReturn: 0.03,
        annualVolatility: 0.02,
        ...overrides,
      }
    }
    return entry
  })
}

function marketReturns(rate = 0): MarketReturns {
  return {
    bull: { cash: rate + 0.05 },
    base: { cash: rate },
    bear: { cash: rate - 0.05 },
  }
}

describe('deterministic projection', () => {
  it('matches a zero-return projection with the fixed net position', () => {
    const result = simulateScenario({
      baseline,
      objective: objective({ targetNav: 1_000_000_000 }),
      allocation: { cash: 1 },
      marketReturns: marketReturns(0),
      market: 'base',
    })
    expect(result.status).toBe('achieved')
    expect(result.finalInvestableValue).toBeCloseTo(100_000_000, 6)
    expect(result.finalTotalNav).toBeCloseTo(1_000_000_000, 6)
    expect(result.gap).toBeCloseTo(0, 6)
  })

  it('orders bull above base above bear', () => {
    const bull = simulateScenario({
      baseline,
      objective: objective(),
      allocation: { cash: 1 },
      marketReturns: marketReturns(0),
      market: 'bull',
    })
    const base = simulateScenario({
      baseline,
      objective: objective(),
      allocation: { cash: 1 },
      marketReturns: marketReturns(0),
      market: 'base',
    })
    const bear = simulateScenario({
      baseline,
      objective: objective(),
      allocation: { cash: 1 },
      marketReturns: marketReturns(0),
      market: 'bear',
    })
    expect(bull.finalTotalNav).toBeGreaterThan(base.finalTotalNav)
    expect(base.finalTotalNav).toBeGreaterThan(bear.finalTotalNav)
  })

  it('applies contributions at the configured timing', () => {
    const end = simulateScenario({
      baseline,
      objective: objective({ monthlyContribution: 1_000_000 }),
      allocation: { cash: 1 },
      marketReturns: marketReturns(0.05),
      market: 'base',
    })
    const beginning = simulateScenario({
      baseline,
      objective: objective({
        monthlyContribution: 1_000_000,
        contributionTiming: 'beginning_of_month',
      }),
      allocation: { cash: 1 },
      marketReturns: marketReturns(0.05),
      market: 'base',
    })
    expect(beginning.finalInvestableValue).toBeGreaterThan(end.finalInvestableValue)
    expect(end.totalExternalContributions).toBeCloseTo(120_000_000, 6)
  })

  it('reports missing market returns instead of inventing them', () => {
    const result = simulateScenario({
      baseline,
      objective: objective(),
      allocation: { cash: 1 },
      marketReturns: { bull: {}, base: {}, bear: {} },
      market: 'bull',
    })
    expect(result.status).toBe('incomplete')
    expect(result.missingGroups).toEqual(['cash'])
    expect(result.points).toHaveLength(0)
  })

  it('marks an incomplete allocation as incomplete', () => {
    const result = simulateScenario({
      baseline,
      objective: objective(),
      allocation: { cash: 0.5 },
      marketReturns: marketReturns(0.05),
      market: 'base',
    })
    expect(result.status).toBe('incomplete')
    expect(result.incompleteReasons).toContain('allocation-incomplete')
  })

  it('builds a scenario result for all three paths', () => {
    const calculation = calculateScenarioResult({
      baseline,
      objective: objective(),
      riskProfile: {
        profile: 'moderate',
        targetAnnualVolatility: 0.15,
        maximumDrawdownTolerance: 0.2,
        minimumLiquidAllocation: 0,
        capitalPreservation: 'medium',
      },
      assumptions: {
        assetGroups: assumptions(),
        correlations: [],
        marketReturns: marketReturns(0.05),
      },
      allocation: { cash: 1 },
    })
    expect(calculation.result.projectedNavAtTargetDate.bull).toBeGreaterThan(
      calculation.result.projectedNavAtTargetDate.base,
    )
    expect(calculation.result.goalStatus.base).toBe('not_achieved')
    expect(calculation.result.totalExternalContributions).toBe(0)
  })
})
