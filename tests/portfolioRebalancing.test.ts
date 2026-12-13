import { describe, expect, it } from 'vitest'
import { buildPortfolioBaseline } from '../src/domain/portfolioPlanning'
import { buildRebalancePlan } from '../src/domain/portfolioRebalancing'
import type { Asset } from '../src/domain/types'

const now = '2026-01-01T00:00:00.000Z'

function asset(group: Asset['group'], value: number, archived = false): Asset {
  return {
    id: crypto.randomUUID(),
    name: group,
    group,
    value,
    archived,
    createdAt: now,
    updatedAt: now,
  }
}

const baseline = buildPortfolioBaseline({
  planId: 'plan',
  capturedAt: now,
  assets: [
    asset('cash', 100_000_000),
    asset('stocks', 50_000_000),
    asset('realEstate', 1_000_000_000),
    asset('cash', 500_000_000, true),
  ],
  liabilities: [],
})

describe('rebalancing action plan', () => {
  it('compares current investable value with the target', () => {
    const plan = buildRebalancePlan({
      baseline,
      allocation: { cash: 0.4, stocks: 0.6 },
    })
    expect(plan.totalInvestableValue).toBe(150_000_000)
    const cash = plan.actions.find((action) => action.group === 'cash')
    const stocks = plan.actions.find((action) => action.group === 'stocks')
    expect(cash?.currentInvestableValue).toBe(100_000_000)
    expect(cash?.targetValue).toBe(60_000_000)
    expect(cash?.action).toBe('sell')
    expect(cash?.adjustmentValue).toBe(-40_000_000)
    expect(stocks?.action).toBe('buy')
    expect(stocks?.adjustmentValue).toBe(40_000_000)
  })

  it('keeps non-investable holdings out of buy and sell instructions', () => {
    const plan = buildRebalancePlan({
      baseline,
      allocation: { cash: 0.4, stocks: 0.6 },
    })
    const property = plan.actions.find((action) => action.group === 'realEstate')
    expect(property?.currentInvestableValue).toBe(0)
    expect(property?.adjustmentValue).toBe(0)
    expect(property?.action).toBe('hold')
  })

  it('spreads the adjustment over the configured months', () => {
    const plan = buildRebalancePlan({
      baseline,
      allocation: { cash: 0.4, stocks: 0.6 },
      mode: 'gradual',
      months: 4,
    })
    const stocks = plan.perPeriodActions?.find((action) => action.group === 'stocks')
    expect(stocks?.adjustmentValue).toBeCloseTo(10_000_000, 6)
    expect(stocks?.action).toBe('buy')
  })

  it('uses new contributions for underweight groups first', () => {
    const plan = buildRebalancePlan({
      baseline,
      allocation: { cash: 0.4, stocks: 0.6 },
      mode: 'contribution',
      monthlyContribution: 10_000_000,
    })
    expect(plan.contributionActions).toHaveLength(1)
    expect(plan.contributionActions?.[0]?.group).toBe('stocks')
    expect(plan.contributionActions?.[0]?.amount).toBeCloseTo(10_000_000, 6)
    expect(plan.unallocatedContribution).toBe(0)
  })

  it('leaves excess contributions unallocated', () => {
    const plan = buildRebalancePlan({
      baseline,
      allocation: { cash: 0.4, stocks: 0.6 },
      mode: 'contribution',
      monthlyContribution: 100_000_000,
    })
    expect(plan.contributionActions?.[0]?.amount).toBeCloseTo(40_000_000, 6)
    expect(plan.unallocatedContribution).toBeCloseTo(60_000_000, 6)
  })

  it('treats a zero adjustment as hold', () => {
    const plan = buildRebalancePlan({
      baseline,
      allocation: { cash: 2 / 3, stocks: 1 / 3 },
      holdThreshold: 1,
    })
    expect(plan.actions.find((action) => action.group === 'cash')?.action).toBe('hold')
  })
})
