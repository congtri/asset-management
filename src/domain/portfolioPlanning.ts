import {
  ASSET_GROUPS,
  type AdvancedPlanningAssumptions,
  type Asset,
  type AssetGroup,
  type AssetGroupAssumption,
  type ContributionTiming,
  type CorrelationAssumption,
  type Liability,
  type LiquidityLevel,
  type PlanningBaselineAsset,
  type PlanningBaselineLiability,
  type PlanningBaselineTotals,
  type PlanningObjective,
  type PlanningRiskProfile,
  type PortfolioBaseline,
} from './types'
import { isValidIsoDate, parseIsoDate, todayIso } from './periods'

/** Planner defaults are editable starting points, never silent market forecasts. */
export const DEFAULT_LIQUIDITY: Record<AssetGroup, LiquidityLevel> = {
  cash: 'high',
  savings: 'high',
  stocks: 'high',
  gold: 'medium',
  realEstate: 'low',
  other: 'low',
}

export const DEFAULT_INVESTABLE: Record<AssetGroup, boolean> = {
  cash: true,
  savings: true,
  stocks: true,
  gold: true,
  realEstate: false,
  other: false,
}

export const GOAL_CALCULATION_VERSION = 1

const MS_PER_DAY = 86_400_000

export function defaultObjective(now: Date = new Date()): PlanningObjective {
  const target = new Date(now.getFullYear() + 10, now.getMonth(), now.getDate())
  return {
    targetNav: 0,
    targetDate: todayIso(target),
    targetType: 'nominal',
    inflationRate: 0.05,
    monthlyContribution: 0,
    contributionGrowthRate: 0,
    contributionTiming: 'end_of_month',
  }
}

export function defaultRiskProfile(): PlanningRiskProfile {
  return {
    profile: 'moderate',
    targetAnnualVolatility: 0.15,
    maximumDrawdownTolerance: 0.2,
    minimumLiquidAllocation: 0.1,
    capitalPreservation: 'medium',
  }
}

/** Profile presets prefill numeric limits. Explicit numbers stay editable. */
export function riskPreset(profile: PlanningRiskProfile['profile']): PlanningRiskProfile {
  switch (profile) {
    case 'conservative':
      return {
        profile,
        targetAnnualVolatility: 0.08,
        maximumDrawdownTolerance: 0.1,
        minimumLiquidAllocation: 0.2,
        maximumIlliquidAllocation: 0.2,
        capitalPreservation: 'high',
      }
    case 'aggressive':
      return {
        profile,
        targetAnnualVolatility: 0.25,
        maximumDrawdownTolerance: 0.35,
        minimumLiquidAllocation: 0.05,
        maximumIlliquidAllocation: 0.5,
        capitalPreservation: 'low',
      }
    case 'moderate':
    default:
      return {
        profile: 'moderate',
        targetAnnualVolatility: 0.15,
        maximumDrawdownTolerance: 0.2,
        minimumLiquidAllocation: 0.1,
        maximumIlliquidAllocation: 0.4,
        capitalPreservation: 'medium',
      }
  }
}

export function defaultAdvancedAssumptions(): AdvancedPlanningAssumptions {
  return {
    nonInvestableGrowth: {},
    liability: { annualInterestRate: 0, monthlyPayment: 0 },
    sellTaxRate: 0,
    monteCarlo: { trials: 1000, seed: 1, distribution: 'normal' },
    historicalReturns: [],
  }
}

export function defaultGroupAssumptions(): AssetGroupAssumption[] {
  return ASSET_GROUPS.map((group) => ({
    group,
    enabled: true,
    expectedAnnualReturn: null,
    annualVolatility: null,
    minimumWeight: 0,
    maximumWeight: 1,
    liquidity: DEFAULT_LIQUIDITY[group],
  }))
}

/**
 * Illustrative correlation preset. It is intentionally not applied by default:
 * the user must accept it explicitly before any risk calculation uses it.
 */
const ILLUSTRATIVE_CORRELATIONS: Record<string, number> = {
  'cash|savings': 0.6,
  'cash|stocks': 0.05,
  'cash|gold': 0.05,
  'cash|realEstate': 0,
  'cash|other': 0.1,
  'savings|stocks': 0.1,
  'savings|gold': 0.05,
  'savings|realEstate': 0.05,
  'savings|other': 0.1,
  'stocks|gold': 0.15,
  'stocks|realEstate': 0.2,
  'stocks|other': 0.3,
  'gold|realEstate': 0.1,
  'gold|other': 0.1,
  'realEstate|other': 0.1,
}

export function canonicalPair(a: AssetGroup, b: AssetGroup): [AssetGroup, AssetGroup] {
  return ASSET_GROUPS.indexOf(a) <= ASSET_GROUPS.indexOf(b) ? [a, b] : [b, a]
}

export function pairKey(a: AssetGroup, b: AssetGroup): string {
  const [first, second] = canonicalPair(a, b)
  return `${first}|${second}`
}

export function illustrativeCorrelations(
  groups: readonly AssetGroup[] = ASSET_GROUPS,
): CorrelationAssumption[] {
  const out: CorrelationAssumption[] = []
  for (let i = 0; i < groups.length; i += 1) {
    for (let j = i + 1; j < groups.length; j += 1) {
      const [groupA, groupB] = canonicalPair(groups[i], groups[j])
      out.push({
        groupA,
        groupB,
        correlation: ILLUSTRATIVE_CORRELATIONS[`${groupA}|${groupB}`] ?? 0.1,
      })
    }
  }
  return out
}

export function correlationValue(
  correlations: readonly CorrelationAssumption[],
  a: AssetGroup,
  b: AssetGroup,
): number | null {
  if (a === b) return 1
  const key = pairKey(a, b)
  const match = correlations.find((entry) => pairKey(entry.groupA, entry.groupB) === key)
  return match ? match.correlation : null
}

export function baselineAssetFromAsset(asset: Asset): PlanningBaselineAsset {
  return {
    assetId: asset.id,
    name: asset.name,
    group: asset.group,
    value: Math.round(asset.value),
    archived: false,
    ...(asset.symbol?.trim() ? { symbol: asset.symbol.trim() } : {}),
    ...(asset.sector?.trim() ? { sector: asset.sector.trim() } : {}),
    investable: DEFAULT_INVESTABLE[asset.group],
    liquidity: DEFAULT_LIQUIDITY[asset.group],
  }
}

export function baselineLiabilityFromLiability(liability: Liability): PlanningBaselineLiability {
  return {
    liabilityId: liability.id,
    name: liability.name,
    term: liability.term,
    amount: Math.round(liability.amount),
  }
}

export function baselineTotals(
  assets: readonly PlanningBaselineAsset[],
  liabilities: readonly PlanningBaselineLiability[],
): PlanningBaselineTotals {
  let totalAssets = 0
  let investableAssetValue = 0
  let liquidAssetValue = 0
  for (const asset of assets) {
    totalAssets += asset.value
    if (asset.investable) investableAssetValue += asset.value
    if (asset.liquidity === 'high') liquidAssetValue += asset.value
  }
  const totalLiabilities = liabilities.reduce((sum, liability) => sum + liability.amount, 0)
  return {
    totalAssets,
    totalLiabilities,
    totalNav: totalAssets - totalLiabilities,
    investableAssetValue,
    nonInvestableAssetValue: totalAssets - investableAssetValue,
    liquidAssetValue,
  }
}

export function buildPortfolioBaseline(input: {
  planId: string
  assets: Asset[]
  liabilities: Liability[]
  capturedAt?: string
  id?: string
}): PortfolioBaseline {
  const active = input.assets.filter((asset) => !asset.archived)
  const assets = active.map(baselineAssetFromAsset)
  const liabilities = input.liabilities.map(baselineLiabilityFromLiability)
  return {
    id: input.id ?? crypto.randomUUID(),
    planId: input.planId,
    capturedAt: input.capturedAt ?? new Date().toISOString(),
    source: 'live_assets',
    assets,
    liabilities,
    totals: baselineTotals(assets, liabilities),
  }
}

export type BaselinePolicyPatch = Partial<
  Pick<PlanningBaselineAsset, 'investable' | 'liquidity' | 'exclusionNote'>
>

function applyBaselinePolicyPatch(
  asset: PlanningBaselineAsset,
  patch: BaselinePolicyPatch,
): PlanningBaselineAsset {
  const next = { ...asset, ...patch }
  if (patch.exclusionNote !== undefined) {
    const note = patch.exclusionNote.trim()
    if (note) next.exclusionNote = note
    else delete next.exclusionNote
  }
  return next
}

export function updateBaselinePolicy(
  baseline: PortfolioBaseline,
  assetId: string,
  patch: BaselinePolicyPatch,
): PortfolioBaseline {
  const assets = baseline.assets.map((asset) =>
    asset.assetId === assetId ? applyBaselinePolicyPatch(asset, patch) : asset,
  )
  return { ...baseline, assets, totals: baselineTotals(assets, baseline.liabilities) }
}

/**
 * Baseline classification is edited per asset group. The patch applies to every
 * captured asset in the group so downstream calculations keep their per-asset
 * detail without asking the user to classify each holding.
 */
export function updateBaselineGroupPolicy(
  baseline: PortfolioBaseline,
  group: AssetGroup,
  patch: BaselinePolicyPatch,
): PortfolioBaseline {
  const assets = baseline.assets.map((asset) =>
    asset.group === group ? applyBaselinePolicyPatch(asset, patch) : asset,
  )
  return { ...baseline, assets, totals: baselineTotals(assets, baseline.liabilities) }
}

export function nonInvestableNetPosition(baseline: PortfolioBaseline): number {
  return baseline.totals.nonInvestableAssetValue - baseline.totals.totalLiabilities
}

export interface PlanningHorizon {
  startDate: string
  targetDate: string
  /** Whole months, rounded from calendar days / 365. */
  months: number
  years: number
}

export function planningHorizon(
  capturedAt: string,
  targetDate: string,
): PlanningHorizon | null {
  if (!isValidIsoDate(targetDate)) return null
  const captured = new Date(capturedAt)
  if (Number.isNaN(captured.getTime())) return null
  const startDate = todayIso(captured)
  const days = Math.round(
    (parseIsoDate(targetDate).getTime() - parseIsoDate(startDate).getTime()) / MS_PER_DAY,
  )
  if (!Number.isFinite(days) || days <= 0) return null
  const months = Math.max(1, Math.round((days * 12) / 365))
  return { startDate, targetDate, months, years: months / 12 }
}

export function nominalTargetNav(
  objective: PlanningObjective,
  horizon: PlanningHorizon,
): number | null {
  if (!Number.isFinite(objective.targetNav) || objective.targetNav <= 0) return null
  if (objective.targetType === 'nominal') return Math.round(objective.targetNav)
  if (!Number.isFinite(objective.inflationRate)) return null
  const nominal = objective.targetNav * (1 + objective.inflationRate) ** horizon.years
  if (!Number.isFinite(nominal)) return null
  return Math.round(nominal)
}

export function annualToMonthly(annual: number): number {
  return (1 + annual) ** (1 / 12) - 1
}

export function monthlyToAnnual(monthly: number): number {
  return (1 + monthly) ** 12 - 1
}

/** Effective annual contribution growth is applied smoothly per month. */
export function contributionForMonth(
  objective: PlanningObjective,
  monthIndex: number,
): number {
  if (monthIndex < 1) return 0
  const growth = objective.contributionGrowthRate
  if (!Number.isFinite(growth) || growth === 0) return objective.monthlyContribution
  const factor = (1 + growth) ** ((monthIndex - 1) / 12)
  return objective.monthlyContribution * factor
}

export function totalContributions(
  objective: PlanningObjective,
  months: number,
): number {
  let total = 0
  for (let month = 1; month <= months; month += 1) {
    total += contributionForMonth(objective, month)
  }
  return total
}

/**
 * Deterministic month-by-month value of the investable portfolio. Contributions
 * are applied before (beginning) or after (end) each month's return.
 */
export function investableValueAtHorizon(
  startValue: number,
  monthlyReturn: number,
  objective: PlanningObjective,
  months: number,
): number {
  let value = startValue
  for (let month = 1; month <= months; month += 1) {
    const contribution = contributionForMonth(objective, month)
    if (objective.contributionTiming === 'beginning_of_month') value += contribution
    value *= 1 + monthlyReturn
    if (objective.contributionTiming === 'end_of_month') value += contribution
  }
  return value
}

export type RequiredReturnReason =
  | 'ok'
  | 'horizon-invalid'
  | 'target-invalid'
  | 'no-investable-assets'
  | 'target-covered'
  | 'target-reachable-without-return'
  | 'target-unreachable'

export interface RequiredReturnResult {
  requiredAnnualReturn: number | null
  requiredMonthlyReturn: number | null
  nominalTargetNav: number | null
  requiredInvestableTarget: number | null
  startingInvestable: number
  months: number
  reason: RequiredReturnReason
  converged: boolean
}

const BISECTION_LOW = -0.9
const BISECTION_HIGH = 1
const BISECTION_TOLERANCE = 1e-12
const BISECTION_MAX_ITERATIONS = 200

export function requiredReturn(
  baseline: PortfolioBaseline,
  objective: PlanningObjective,
): RequiredReturnResult {
  const horizon = planningHorizon(baseline.capturedAt, objective.targetDate)
  const startingInvestable = baseline.totals.investableAssetValue
  const empty = {
    requiredAnnualReturn: null,
    requiredMonthlyReturn: null,
    startingInvestable,
    months: horizon?.months ?? 0,
    converged: false,
  }
  if (!horizon) {
    return {
      ...empty,
      nominalTargetNav: null,
      requiredInvestableTarget: null,
      reason: 'horizon-invalid',
    }
  }
  const target = nominalTargetNav(objective, horizon)
  if (target === null) {
    return {
      ...empty,
      nominalTargetNav: null,
      requiredInvestableTarget: null,
      reason: 'target-invalid',
    }
  }
  const fixedNetPosition = nonInvestableNetPosition(baseline)
  const requiredInvestableTarget = target - fixedNetPosition
  if (requiredInvestableTarget <= 0) {
    return {
      ...empty,
      nominalTargetNav: target,
      requiredInvestableTarget,
      reason: 'target-covered',
    }
  }
  const hasContributions = objective.monthlyContribution > 0
  if (startingInvestable <= 0 && !hasContributions) {
    return {
      ...empty,
      nominalTargetNav: target,
      requiredInvestableTarget,
      reason: 'no-investable-assets',
    }
  }
  if (!hasContributions) {
    const cagr =
      (requiredInvestableTarget / startingInvestable) ** (1 / horizon.years) - 1
    if (!Number.isFinite(cagr)) {
      return {
        ...empty,
        nominalTargetNav: target,
        requiredInvestableTarget,
        reason: 'target-unreachable',
      }
    }
    return {
      requiredAnnualReturn: cagr,
      requiredMonthlyReturn: annualToMonthly(cagr),
      nominalTargetNav: target,
      requiredInvestableTarget,
      startingInvestable,
      months: horizon.months,
      reason: 'ok',
      converged: true,
    }
  }

  const valueAt = (monthly: number) =>
    investableValueAtHorizon(
      startingInvestable,
      monthly,
      objective,
      horizon.months,
    )

  const low = BISECTION_LOW
  const high = BISECTION_HIGH
  const lowGap = valueAt(low) - requiredInvestableTarget
  const highGap = valueAt(high) - requiredInvestableTarget
  if (highGap < 0) {
    return {
      ...empty,
      nominalTargetNav: target,
      requiredInvestableTarget,
      reason: 'target-unreachable',
    }
  }
  if (lowGap > 0) {
    return {
      ...empty,
      nominalTargetNav: target,
      requiredInvestableTarget,
      reason: 'target-reachable-without-return',
    }
  }

  let lower = low
  let upper = high
  let monthly = (lower + upper) / 2
  let converged = false
  for (let iteration = 0; iteration < BISECTION_MAX_ITERATIONS; iteration += 1) {
    monthly = (lower + upper) / 2
    const gap = valueAt(monthly) - requiredInvestableTarget
    if (Math.abs(gap) <= BISECTION_TOLERANCE) {
      converged = true
      break
    }
    if (gap < 0) lower = monthly
    else upper = monthly
  }

  return {
    requiredAnnualReturn: monthlyToAnnual(monthly),
    requiredMonthlyReturn: monthly,
    nominalTargetNav: target,
    requiredInvestableTarget,
    startingInvestable,
    months: horizon.months,
    reason: 'ok',
    converged,
  }
}

export function contributionTimingLabel(timing: ContributionTiming): string {
  return timing === 'beginning_of_month' ? 'Beginning of month' : 'End of month'
}
