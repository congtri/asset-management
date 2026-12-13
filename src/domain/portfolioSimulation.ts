import {
  ASSET_GROUPS,
  type AssetGroup,
  type AssetGroupAssumption,
  type GoalStatus,
  type MarketReturns,
  type MarketScenario,
  type PlanningObjective,
  type PlanningRiskProfile,
  type PortfolioBaseline,
  type PortfolioProjectionPoint,
  type PortfolioScenarioResult,
} from './types'
import {
  GOAL_CALCULATION_VERSION,
  contributionForMonth,
  nonInvestableNetPosition,
  nominalTargetNav,
  planningHorizon,
  requiredReturn,
  type PlanningHorizon,
} from './portfolioPlanning'
import {
  expectedAnnualReturn,
  monthlyPortfolioReturn,
  portfolioVolatility,
  totalWeight,
  WEIGHT_TOLERANCE,
  weightFor,
} from './portfolioAllocation'
import { parseIsoDate } from './periods'

export type SimulationIncompleteReason =
  | 'horizon-invalid'
  | 'target-invalid'
  | 'missing-market-returns'
  | 'allocation-incomplete'
  | 'no-allocation'

export interface SimulationInput {
  baseline: PortfolioBaseline
  objective: PlanningObjective
  allocation: Partial<Record<AssetGroup, number>>
  marketReturns: MarketReturns
  market: MarketScenario
}

export interface SimulationResult {
  market: MarketScenario
  horizon: PlanningHorizon | null
  months: number
  points: PortfolioProjectionPoint[]
  finalInvestableValue: number
  finalTotalNav: number
  nominalTargetNav: number | null
  gap: number | null
  totalExternalContributions: number
  status: GoalStatus
  incompleteReasons: SimulationIncompleteReason[]
  missingGroups: AssetGroup[]
  monthlyReturn: number | null
}

function monthLabel(startDate: string, offset: number): string {
  const start = parseIsoDate(startDate)
  const date = new Date(start.getFullYear(), start.getMonth() + offset, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function simulateScenario(input: SimulationInput): SimulationResult {
  const horizon = planningHorizon(input.baseline.capturedAt, input.objective.targetDate)
  const reasons: SimulationIncompleteReason[] = []
  const missingGroups: AssetGroup[] = []
  const total = totalWeight(input.allocation)

  if (!horizon) {
    return {
      market: input.market,
      horizon: null,
      months: 0,
      points: [],
      finalInvestableValue: input.baseline.totals.investableAssetValue,
      finalTotalNav: input.baseline.totals.totalNav,
      nominalTargetNav: null,
      gap: null,
      totalExternalContributions: 0,
      status: 'incomplete',
      incompleteReasons: ['horizon-invalid'],
      missingGroups,
      monthlyReturn: null,
    }
  }

  if (total <= WEIGHT_TOLERANCE) reasons.push('no-allocation')
  else if (Math.abs(total - 1) > WEIGHT_TOLERANCE) reasons.push('allocation-incomplete')

  const returns = input.marketReturns[input.market]
  for (const group of ASSET_GROUPS) {
    if (weightFor(input.allocation, group) <= 0) continue
    const annual = returns[group]
    if (annual === undefined || !Number.isFinite(annual) || annual <= -1) {
      missingGroups.push(group)
    }
  }
  if (missingGroups.length > 0) reasons.push('missing-market-returns')

  const target = nominalTargetNav(input.objective, horizon)
  if (target === null) reasons.push('target-invalid')

  if (missingGroups.length > 0) {
    return {
      market: input.market,
      horizon,
      months: horizon.months,
      points: [],
      finalInvestableValue: input.baseline.totals.investableAssetValue,
      finalTotalNav: input.baseline.totals.totalNav,
      nominalTargetNav: target,
      gap: null,
      totalExternalContributions: 0,
      status: 'incomplete',
      incompleteReasons: reasons,
      missingGroups,
      monthlyReturn: null,
    }
  }

  const monthlyReturn = monthlyPortfolioReturn(input.allocation, returns) ?? 0
  const fixedNetPosition = nonInvestableNetPosition(input.baseline)
  let investable = input.baseline.totals.investableAssetValue
  let contributions = 0
  const points: PortfolioProjectionPoint[] = []

  for (let month = 1; month <= horizon.months; month += 1) {
    const contribution = contributionForMonth(input.objective, month)
    contributions += contribution
    if (input.objective.contributionTiming === 'beginning_of_month') {
      investable += contribution
    }
    investable *= 1 + monthlyReturn
    if (input.objective.contributionTiming === 'end_of_month') {
      investable += contribution
    }
    points.push({
      period: monthLabel(horizon.startDate, month),
      marketScenario: input.market,
      investablePortfolioValue: investable,
      totalNav: investable + fixedNetPosition,
      cumulativeExternalContributions: contributions,
    })
  }

  const finalTotalNav = investable + fixedNetPosition
  const gap = target === null ? null : finalTotalNav - target
  const status: GoalStatus =
    reasons.length > 0 || target === null
      ? 'incomplete'
      : gap !== null && gap >= 0
        ? 'achieved'
        : 'not_achieved'

  return {
    market: input.market,
    horizon,
    months: horizon.months,
    points,
    finalInvestableValue: investable,
    finalTotalNav,
    nominalTargetNav: target,
    gap,
    totalExternalContributions: contributions,
    status,
    incompleteReasons: reasons,
    missingGroups,
    monthlyReturn,
  }
}

export interface ScenarioCalculationInput {
  baseline: PortfolioBaseline
  objective: PlanningObjective
  riskProfile: PlanningRiskProfile
  assumptions: {
    assetGroups: readonly AssetGroupAssumption[]
    marketReturns: MarketReturns
    correlations: Parameters<typeof portfolioVolatility>[2]
  }
  allocation: Partial<Record<AssetGroup, number>>
}

export interface ScenarioCalculationResult {
  result: PortfolioScenarioResult
  simulations: Record<MarketScenario, SimulationResult>
}

export function calculateScenarioResult(
  input: ScenarioCalculationInput,
): ScenarioCalculationResult {
  const simulations: Record<MarketScenario, SimulationResult> = {
    bull: simulateScenario({
      baseline: input.baseline,
      objective: input.objective,
      allocation: input.allocation,
      marketReturns: input.assumptions.marketReturns,
      market: 'bull',
    }),
    base: simulateScenario({
      baseline: input.baseline,
      objective: input.objective,
      allocation: input.allocation,
      marketReturns: input.assumptions.marketReturns,
      market: 'base',
    }),
    bear: simulateScenario({
      baseline: input.baseline,
      objective: input.objective,
      allocation: input.allocation,
      marketReturns: input.assumptions.marketReturns,
      market: 'bear',
    }),
  }

  const required = requiredReturn(input.baseline, input.objective)
  const expected = expectedAnnualReturn(input.allocation, input.assumptions.assetGroups)
  const volatility = portfolioVolatility(
    input.allocation,
    input.assumptions.assetGroups,
    input.assumptions.correlations,
  )

  return {
    result: {
      calculationVersion: GOAL_CALCULATION_VERSION,
      calculatedAt: new Date().toISOString(),
      requiredAnnualReturn: required.requiredAnnualReturn,
      expectedAnnualReturn: expected,
      annualVolatility: volatility,
      projectedNavAtTargetDate: {
        bull: simulations.bull.finalTotalNav,
        base: simulations.base.finalTotalNav,
        bear: simulations.bear.finalTotalNav,
      },
      goalGapAtTargetDate: {
        bull: simulations.bull.gap ?? 0,
        base: simulations.base.gap ?? 0,
        bear: simulations.bear.gap ?? 0,
      },
      totalExternalContributions: simulations.base.totalExternalContributions,
      goalStatus: {
        bull: simulations.bull.status,
        base: simulations.base.status,
        bear: simulations.bear.status,
      },
    },
    simulations,
  }
}
