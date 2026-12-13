import { balanceSheetOf, totalsOf } from './netWorth'
import {
  PLANNER_GROUPS,
  type Asset,
  type Liability,
  type PlannerAllocation,
  type PlannerConfig,
  type PlannerGroup,
  type PlannerScenario,
} from './types'

export const DEFAULT_TARGET_NAV = 5_000_000_000
export const DEFAULT_YEARS = 5
export const DEFAULT_INFLATION_RATE = 0.05
export const DEFAULT_CORRELATION = 0.5

export const DEFAULT_RETURNS: Record<PlannerScenario, Record<PlannerGroup, number>> = {
  bear: {
    gold: 0,
    cash: 0,
    savings: 0.045,
    stocks: 0,
    realEstate: 0,
    other: 0.01,
  },
  base: {
    gold: 0.06,
    cash: 0,
    savings: 0.06,
    stocks: 0.09,
    realEstate: 0.07,
    other: 0.05,
  },
  bull: {
    gold: 0.1,
    cash: 0,
    savings: 0.07,
    stocks: 0.14,
    realEstate: 0.1,
    other: 0.07,
  },
}

export const DEFAULT_VOLATILITY: Record<PlannerGroup, number> = {
  gold: 0.18,
  cash: 0,
  savings: 0,
  stocks: 0.25,
  realEstate: 0.1,
  other: 0.06,
}

export function scenarioReturns(scenario: PlannerScenario): Record<PlannerGroup, number> {
  return { ...DEFAULT_RETURNS[scenario] }
}

export function emptyPlannerAllocation(): PlannerAllocation {
  return { gold: 0, cash: 0, savings: 0, stocks: 0, realEstate: 0, other: 0 }
}

/**
 * Normalises a stored allocation. Older configurations stored only the five
 * ledger groups, so the leftover share becomes "Other" for backward
 * compatibility. Invalid or negative values are dropped.
 */
export function normalizeAllocation(
  value: Partial<Record<PlannerGroup, number>> | null | undefined,
): PlannerAllocation {
  const allocation = emptyPlannerAllocation()
  if (!value) return allocation

  let total = 0
  for (const group of PLANNER_GROUPS) {
    if (group === 'other') continue
    const share = value[group]
    if (typeof share !== 'number' || !Number.isFinite(share) || share <= 0) continue
    allocation[group] = share
    total += share
  }

  const other = value.other
  allocation.other =
    typeof other === 'number' && Number.isFinite(other) && other >= 0
      ? other
      : Math.max(0, Math.min(1, 1 - total))
  return allocation
}

/** Fills missing or invalid per-group returns with the base-case defaults. */
export function normalizeReturns(
  value: Partial<Record<PlannerGroup, number>> | null | undefined,
): Record<PlannerGroup, number> {
  const returns = scenarioReturns('base')
  if (!value) return returns
  for (const group of PLANNER_GROUPS) {
    const rate = value[group]
    if (typeof rate === 'number' && Number.isFinite(rate)) {
      returns[group] = Math.min(1, Math.max(0, rate))
    }
  }
  return returns
}

/**
 * Allocation shares derived from active (non-archived) asset values.
 * All six groups are stored explicitly; the sum is 100% when the ledger has
 * assets.
 */
export function ledgerAllocation(assets: Asset[]): PlannerAllocation {
  const totals = totalsOf(assets)
  const allocation = emptyPlannerAllocation()
  if (totals.total <= 0) return allocation
  for (const group of PLANNER_GROUPS) {
    allocation[group] = totals.groups[group] / totals.total
  }
  return allocation
}

export function defaultPlannerConfig(assets: Asset[]): PlannerConfig {
  return {
    version: 1,
    targetNav: DEFAULT_TARGET_NAV,
    targetMode: 'real',
    years: DEFAULT_YEARS,
    inflationRate: DEFAULT_INFLATION_RATE,
    monthlyContribution: 0,
    scenario: 'base',
    allocation: ledgerAllocation(assets),
    desiredReturn: null,
    returns: scenarioReturns('base'),
    volatility: { ...DEFAULT_VOLATILITY },
    correlation: DEFAULT_CORRELATION,
    updatedAt: new Date().toISOString(),
  }
}

export function currentNavOf(assets: Asset[], liabilities: Liability[]): number {
  return balanceSheetOf(assets, liabilities).netWorth
}

export type AllocationCheck =
  | {
      ok: true
      weights: Record<PlannerGroup, number>
      total: number
      unallocated: number
    }
  | { ok: false; reason: 'negative' | 'exceeds' }

/** Validates the six stored shares and reports any unallocated remainder. */
export function fullAllocation(allocation: PlannerAllocation): AllocationCheck {
  let sum = 0
  for (const group of PLANNER_GROUPS) {
    const value = allocation[group]
    if (!Number.isFinite(value) || value < 0) return { ok: false, reason: 'negative' }
    sum += value
  }
  if (sum > 1 + 1e-9) return { ok: false, reason: 'exceeds' }
  return {
    ok: true,
    weights: { ...allocation },
    total: Math.min(1, sum),
    unallocated: Math.max(0, 1 - sum),
  }
}

/** Largest share the group can take without pushing the total above 100%. */
export function maxShare(allocation: PlannerAllocation, group: PlannerGroup): number {
  const total = PLANNER_GROUPS.reduce((sum, entry) => sum + allocation[entry], 0)
  const headroom = allocation[group] + (1 - total)
  return Math.max(0, Math.min(1, headroom))
}

/**
 * Clamps a slider share to the remaining headroom. When the total is already
 * 100%, a slider can only move down; another group must be reduced first.
 */
export function clampShare(
  allocation: PlannerAllocation,
  group: PlannerGroup,
  share: number,
): number {
  if (!Number.isFinite(share) || share <= 0) return 0
  return Math.min(share, maxShare(allocation, group))
}

export type PlannerRiskProfile = 'neutral' | 'risky'

/** A return above the allocation's expected return is treated as risky. */
export const RISK_TOLERANCE = 0.005

export function classifyRisk(
  desiredReturn: number | null,
  expectedReturn: number | null,
): PlannerRiskProfile | null {
  if (
    desiredReturn === null ||
    expectedReturn === null ||
    !Number.isFinite(desiredReturn) ||
    !Number.isFinite(expectedReturn)
  ) {
    return null
  }
  return desiredReturn > expectedReturn + RISK_TOLERANCE ? 'risky' : 'neutral'
}

/** Nominal target at the target date, in whole VND. */
export function nominalTarget(config: PlannerConfig): number {
  const factor = Math.pow(1 + config.inflationRate, config.years)
  if (!Number.isFinite(factor)) return config.targetNav
  return config.targetMode === 'real' ? config.targetNav * factor : config.targetNav
}

/** Entered target converted back to today's purchasing power. */
export function equivalentToday(config: PlannerConfig): number {
  const factor = Math.pow(1 + config.inflationRate, config.years)
  if (!Number.isFinite(factor) || factor <= 0) return config.targetNav
  const nominal = nominalTarget(config)
  return nominal / factor
}

export function expectedReturn(
  weights: Record<PlannerGroup, number>,
  returns: Record<PlannerGroup, number>,
): number {
  return PLANNER_GROUPS.reduce((sum, group) => sum + weights[group] * returns[group], 0)
}

export function monthlyRate(annualReturn: number): number | null {
  if (!Number.isFinite(annualReturn) || annualReturn <= -1) return null
  return Math.pow(1 + annualReturn, 1 / 12) - 1
}

/** Projected NAV after `years`, with end-of-month contributions. */
export function projectedNav(
  currentNav: number,
  annualReturn: number,
  years: number,
  monthlyContribution: number,
): number | null {
  if (
    !Number.isFinite(currentNav) ||
    !Number.isFinite(years) ||
    !Number.isFinite(monthlyContribution) ||
    currentNav < 0 ||
    years < 0 ||
    monthlyContribution < 0
  ) {
    return null
  }
  const monthly = monthlyRate(annualReturn)
  if (monthly === null) return null
  const months = years * 12
  if (months === 0) return currentNav
  if (Math.abs(monthly) < 1e-12) return currentNav + monthlyContribution * months
  const growth = Math.pow(1 + monthly, months)
  return currentNav * growth + (monthlyContribution * (growth - 1)) / monthly
}

function solveRate(
  currentNav: number,
  target: number,
  years: number,
  monthlyContribution: number,
): number | null {
  let low = -0.99
  let high = 5
  const valueAt = (rate: number) => {
    const value = projectedNav(currentNav, rate, years, monthlyContribution)
    if (value === null) return null
    return value - target
  }
  let lowValue = valueAt(low)
  const highValue = valueAt(high)
  if (lowValue === null || highValue === null) return null
  if (Math.abs(lowValue) < 1) return low
  if (Math.abs(highValue) < 1) return high
  if (Math.sign(lowValue) === Math.sign(highValue)) return null

  for (let iteration = 0; iteration < 100; iteration += 1) {
    const mid = (low + high) / 2
    const midValue = valueAt(mid)
    if (midValue === null) return null
    if (Math.abs(midValue) < 1) return mid
    if (Math.sign(midValue) === Math.sign(lowValue)) {
      low = mid
      lowValue = midValue
    } else {
      high = mid
    }
  }
  return (low + high) / 2
}

/**
 * Annual return needed to reach the nominal target.
 * Without contributions this is the closed-form CAGR; with contributions it is
 * solved by bisection over [-0.99, 5].
 */
export function requiredReturn(
  currentNav: number,
  target: number,
  years: number,
  monthlyContribution: number,
): number | null {
  if (
    !Number.isFinite(currentNav) ||
    !Number.isFinite(target) ||
    !Number.isFinite(years) ||
    !Number.isFinite(monthlyContribution) ||
    currentNav <= 0 ||
    target <= 0 ||
    years <= 0 ||
    monthlyContribution < 0
  ) {
    return null
  }
  if (monthlyContribution === 0) {
    return Math.pow(target / currentNav, 1 / years) - 1
  }
  return solveRate(currentNav, target, years, monthlyContribution)
}

/** Monthly contribution needed to reach the target, rounded up to 1,000 VND. */
export function contributionNeeded(
  currentNav: number,
  annualReturn: number,
  years: number,
  target: number,
): number | null {
  if (
    !Number.isFinite(currentNav) ||
    !Number.isFinite(target) ||
    !Number.isFinite(years) ||
    currentNav < 0 ||
    target < 0 ||
    years <= 0
  ) {
    return null
  }
  const monthly = monthlyRate(annualReturn)
  if (monthly === null) return null
  const months = years * 12
  const growth = Math.pow(1 + monthly, months)
  const contribution =
    Math.abs(monthly) < 1e-12
      ? (target - currentNav) / months
      : ((target - currentNav * growth) * monthly) / (growth - 1)
  if (!Number.isFinite(contribution)) return null
  return Math.ceil(contribution / 1000) * 1000
}

export function portfolioVolatility(
  weights: Record<PlannerGroup, number>,
  volatility: Record<PlannerGroup, number>,
  correlation: number,
): number | null {
  if (!Number.isFinite(correlation)) return null
  const rho = Math.min(1, Math.max(0, correlation))
  let weightedVariance = 0
  let weightedVolatility = 0
  for (const group of PLANNER_GROUPS) {
    const weight = weights[group]
    const sigma = volatility[group]
    if (!Number.isFinite(weight) || !Number.isFinite(sigma)) return null
    weightedVariance += weight * weight * sigma * sigma
    weightedVolatility += weight * sigma
  }
  const variance =
    (1 - rho) * weightedVariance + rho * weightedVolatility * weightedVolatility
  return Math.sqrt(Math.max(0, variance))
}

/** One-sided 1.65-sigma illustrative fall, returned as a positive fraction. */
export function badCaseDrawdown(
  weights: Record<PlannerGroup, number>,
  volatility: Record<PlannerGroup, number>,
): number {
  return PLANNER_GROUPS.reduce(
    (sum, group) => sum + weights[group] * 1.65 * volatility[group],
    0,
  )
}

export interface ProjectionPoint {
  year: number
  value: number
}

export function projectionSeries(
  currentNav: number,
  annualReturn: number,
  years: number,
  monthlyContribution: number,
): ProjectionPoint[] {
  const points: ProjectionPoint[] = []
  for (let year = 0; year <= years; year += 1) {
    const value = projectedNav(currentNav, annualReturn, year, monthlyContribution)
    if (value === null) return []
    points.push({ year, value })
  }
  return points
}

export type PlannerStatus = 'met' | 'not-met' | 'insufficient'

export interface PlannerResult {
  status: PlannerStatus
  weights: Record<PlannerGroup, number> | null
  nominalTarget: number
  equivalentToday: number
  expectedReturn: number | null
  desiredReturn: number | null
  riskProfile: PlannerRiskProfile | null
  requiredReturn: number | null
  projectedNav: number | null
  gap: number | null
  contributionNeeded: number | null
  volatility: number | null
  drawdown: number | null
}

export function computePlannerResult(config: PlannerConfig, currentNav: number): PlannerResult {
  const nominal = nominalTarget(config)
  const today = equivalentToday(config)
  const base: PlannerResult = {
    status: 'insufficient',
    weights: null,
    nominalTarget: nominal,
    equivalentToday: today,
    expectedReturn: null,
    desiredReturn: config.desiredReturn,
    riskProfile: null,
    requiredReturn: null,
    projectedNav: null,
    gap: null,
    contributionNeeded: null,
    volatility: null,
    drawdown: null,
  }

  const allocation = fullAllocation(config.allocation)
  if (
    !allocation.ok ||
    config.targetNav <= 0 ||
    !Number.isFinite(currentNav) ||
    currentNav <= 0 ||
    config.years <= 0
  ) {
    return base
  }

  const weights = allocation.weights
  const expected = expectedReturn(weights, config.returns)
  const riskProfile = classifyRisk(config.desiredReturn, expected)
  const projected = projectedNav(
    currentNav,
    expected,
    config.years,
    config.monthlyContribution,
  )
  const required = requiredReturn(
    currentNav,
    nominal,
    config.years,
    config.monthlyContribution,
  )
  const volatility = portfolioVolatility(weights, config.volatility, config.correlation)
  const drawdown = badCaseDrawdown(weights, config.volatility)

  if (projected === null) {
    return {
      ...base,
      weights,
      expectedReturn: expected,
      riskProfile,
      volatility,
      drawdown,
    }
  }

  const gap = projected - nominal
  const met = gap >= 0
  return {
    status: met ? 'met' : 'not-met',
    weights,
    nominalTarget: nominal,
    equivalentToday: today,
    expectedReturn: expected,
    desiredReturn: config.desiredReturn,
    riskProfile,
    requiredReturn: required,
    projectedNav: projected,
    gap,
    contributionNeeded: met
      ? null
      : contributionNeeded(currentNav, expected, config.years, nominal),
    volatility,
    drawdown,
  }
}

export function scenarioSeries(
  config: PlannerConfig,
  currentNav: number,
  scenario: PlannerScenario,
): ProjectionPoint[] {
  const weights = fullAllocation(config.allocation)
  if (!weights.ok || currentNav <= 0) return []
  const expected = expectedReturn(weights.weights, DEFAULT_RETURNS[scenario])
  return projectionSeries(currentNav, expected, config.years, config.monthlyContribution)
}
