import {
  ASSET_GROUPS,
  type AdvancedPlanningAssumptions,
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
  advanced?: AdvancedPlanningAssumptions
}

export interface SimulationResult {
  market: MarketScenario
  horizon: PlanningHorizon | null
  months: number
  points: PortfolioProjectionPoint[]
  finalInvestableValue: number
  finalTotalNav: number
  endingNonInvestableValue: number
  endingLiabilities: number
  totalInterestPaid: number
  nominalTargetNav: number | null
  gap: number | null
  totalExternalContributions: number
  status: GoalStatus
  incompleteReasons: SimulationIncompleteReason[]
  missingGroups: AssetGroup[]
  monthlyReturn: number | null
}

export function monthLabel(startDate: string, offset: number): string {
  const start = parseIsoDate(startDate)
  const date = new Date(start.getFullYear(), start.getMonth() + offset, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export interface AdvancedProjectionSeries {
  /** Index 0 is the baseline month; index m is after m months. */
  nonInvestableValue: number[]
  liabilities: number[]
  totalInterestPaid: number
}

export function advancedProjectionSeries(
  baseline: PortfolioBaseline,
  months: number,
  advanced?: AdvancedPlanningAssumptions,
): AdvancedProjectionSeries {
  const groupValues = Object.fromEntries(
    ASSET_GROUPS.map((group) => [group, 0]),
  ) as Record<AssetGroup, number>
  for (const asset of baseline.assets) {
    if (!asset.investable) groupValues[asset.group] += asset.value
  }
  const growth = advanced?.nonInvestableGrowth ?? {}
  const monthlyGrowth = Object.fromEntries(
    ASSET_GROUPS.map((group) => {
      const annual = growth[group] ?? 0
      return [group, Number.isFinite(annual) && annual > -1 ? (1 + annual) ** (1 / 12) - 1 : 0]
    }),
  ) as Record<AssetGroup, number>

  const interestRate = advanced?.liability.annualInterestRate ?? 0
  const monthlyRate = Number.isFinite(interestRate) ? interestRate / 12 : 0
  const payment = advanced?.liability.monthlyPayment ?? 0
  let liabilities = baseline.totals.totalLiabilities
  let totalInterestPaid = 0

  const nonInvestableValue = [baseline.totals.nonInvestableAssetValue]
  const liabilitySeries = [liabilities]

  for (let month = 1; month <= months; month += 1) {
    for (const group of ASSET_GROUPS) groupValues[group] *= 1 + monthlyGrowth[group]
    if (payment > 0 && liabilities > 0) {
      const interest = liabilities * monthlyRate
      totalInterestPaid += interest
      liabilities = Math.max(0, liabilities + interest - payment)
    }
    nonInvestableValue.push(
      ASSET_GROUPS.reduce((sum, group) => sum + groupValues[group], 0),
    )
    liabilitySeries.push(liabilities)
  }

  return { nonInvestableValue, liabilities: liabilitySeries, totalInterestPaid }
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
      endingNonInvestableValue: input.baseline.totals.nonInvestableAssetValue,
      endingLiabilities: input.baseline.totals.totalLiabilities,
      totalInterestPaid: 0,
      nominalTargetNav: null,
      gap: null,
      totalExternalContributions: 0,
      status: 'incomplete',
      incompleteReasons: ['horizon-invalid'],
      missingGroups,
      monthlyReturn: null,
    }
  }

  const advancedSeries = advancedProjectionSeries(
    input.baseline,
    horizon.months,
    input.advanced,
  )
  const endingNonInvestableValue = advancedSeries.nonInvestableValue.at(-1) ?? 0
  const endingLiabilities = advancedSeries.liabilities.at(-1) ?? 0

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
      finalTotalNav: endingNonInvestableValue - endingLiabilities,
      endingNonInvestableValue,
      endingLiabilities,
      totalInterestPaid: advancedSeries.totalInterestPaid,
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
      totalNav:
        investable +
        advancedSeries.nonInvestableValue[month] -
        advancedSeries.liabilities[month],
      cumulativeExternalContributions: contributions,
    })
  }

  const finalTotalNav = investable + endingNonInvestableValue - endingLiabilities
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
    endingNonInvestableValue,
    endingLiabilities,
    totalInterestPaid: advancedSeries.totalInterestPaid,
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
  advanced?: AdvancedPlanningAssumptions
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
      advanced: input.advanced,
    }),
    base: simulateScenario({
      baseline: input.baseline,
      objective: input.objective,
      allocation: input.allocation,
      marketReturns: input.assumptions.marketReturns,
      market: 'base',
      advanced: input.advanced,
    }),
    bear: simulateScenario({
      baseline: input.baseline,
      objective: input.objective,
      allocation: input.allocation,
      marketReturns: input.assumptions.marketReturns,
      market: 'bear',
      advanced: input.advanced,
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
