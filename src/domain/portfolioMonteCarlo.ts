import {
  ASSET_GROUPS,
  type AdvancedPlanningAssumptions,
  type AssetGroup,
  type AssetGroupAssumption,
  type CorrelationAssumption,
  type PlanningObjective,
  type PortfolioBaseline,
} from './types'
import {
  annualToMonthly,
  contributionForMonth,
  defaultAdvancedAssumptions,
  nominalTargetNav,
  planningHorizon,
} from './portfolioPlanning'
import {
  buildCovariance,
  isPositiveSemiDefinite,
  totalWeight,
  WEIGHT_TOLERANCE,
  weightFor,
} from './portfolioAllocation'
import { advancedProjectionSeries, monthLabel } from './portfolioSimulation'

export interface MonteCarloInput {
  baseline: PortfolioBaseline
  objective: PlanningObjective
  allocation: Partial<Record<AssetGroup, number>>
  assetGroups: readonly AssetGroupAssumption[]
  correlations: readonly CorrelationAssumption[]
  advanced?: AdvancedPlanningAssumptions
  trials?: number
  seed?: number
}

export interface MonteCarloPercentiles {
  p5: number
  p25: number
  p50: number
  p75: number
  p95: number
  mean: number
}

export interface MonteCarloPoint {
  period: string
  p5: number
  p50: number
  p95: number
}

export interface MonteCarloResult {
  status: 'ok' | 'incomplete' | 'error'
  message:
    | 'ok'
    | 'horizon-invalid'
    | 'target-invalid'
    | 'allocation-incomplete'
    | 'missing-assumptions'
    | 'matrix-not-positive-semidefinite'
  missing: string[]
  trials: number
  seed: number
  months: number
  probabilityOfGoal: number | null
  nominalTargetNav: number | null
  finalNav: MonteCarloPercentiles | null
  maxDrawdown: { average: number; median: number; worst: number } | null
  points: MonteCarloPoint[]
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296
  }
}

function cholesky(matrix: number[][]): number[][] | null {
  const n = matrix.length
  const lower = Array.from({ length: n }, () => new Array<number>(n).fill(0))
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j <= i; j += 1) {
      let sum = matrix[i][j]
      for (let k = 0; k < j; k += 1) sum -= lower[i][k] * lower[j][k]
      if (i === j) {
        if (sum <= 1e-14) return null
        lower[i][i] = Math.sqrt(sum)
      } else {
        if (lower[j][j] === 0) return null
        lower[i][j] = sum / lower[j][j]
      }
    }
  }
  return lower
}

function quantile(sorted: number[], fraction: number): number {
  if (sorted.length === 0) return 0
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.round((sorted.length - 1) * fraction)),
  )
  return sorted[index]
}

function percentiles(values: number[]): MonteCarloPercentiles {
  const sorted = [...values].sort((a, b) => a - b)
  return {
    p5: quantile(sorted, 0.05),
    p25: quantile(sorted, 0.25),
    p50: quantile(sorted, 0.5),
    p75: quantile(sorted, 0.75),
    p95: quantile(sorted, 0.95),
    mean: values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length),
  }
}

export function runMonteCarlo(input: MonteCarloInput): MonteCarloResult {
  const horizon = planningHorizon(input.baseline.capturedAt, input.objective.targetDate)
  const advanced = input.advanced ?? defaultAdvancedAssumptions()
  const trials = Math.min(20_000, Math.max(1, Math.round(input.trials ?? advanced.monteCarlo.trials)))
  const seed = Number.isFinite(input.seed ?? advanced.monteCarlo.seed)
    ? Math.floor(input.seed ?? advanced.monteCarlo.seed)
    : 1
  const empty = {
    status: 'incomplete' as const,
    missing: [] as string[],
    trials,
    seed,
    months: horizon?.months ?? 0,
    probabilityOfGoal: null,
    nominalTargetNav: null,
    finalNav: null,
    maxDrawdown: null,
    points: [] as MonteCarloPoint[],
  }

  if (!horizon) return { ...empty, message: 'horizon-invalid' }
  const target = nominalTargetNav(input.objective, horizon)
  if (target === null) return { ...empty, message: 'target-invalid' }

  const total = totalWeight(input.allocation)
  if (Math.abs(total - 1) > WEIGHT_TOLERANCE || total <= WEIGHT_TOLERANCE) {
    return { ...empty, message: 'allocation-incomplete' }
  }

  const groups = ASSET_GROUPS.filter((group) => weightFor(input.allocation, group) > 0)
  const byGroup = new Map(input.assetGroups.map((entry) => [entry.group, entry]))
  const missing: string[] = []
  for (const group of groups) {
    const entry = byGroup.get(group)
    if (entry?.expectedAnnualReturn === null || entry?.expectedAnnualReturn === undefined) {
      missing.push(group)
    }
    if (entry?.annualVolatility === null || entry?.annualVolatility === undefined) {
      missing.push(group)
    }
  }
  const covariance = buildCovariance(groups, input.assetGroups, input.correlations)
  if (covariance.missing.length > 0) missing.push(...covariance.missing)
  if (missing.length > 0 || !covariance.matrix) {
    return { ...empty, status: 'error', message: 'missing-assumptions', missing }
  }
  if (!isPositiveSemiDefinite(covariance.matrix)) {
    return { ...empty, status: 'error', message: 'matrix-not-positive-semidefinite' }
  }

  const monthlyCovariance = covariance.matrix.map((row) => row.map((value) => value / 12))
  const diagonal = monthlyCovariance.map((row, index) => row[index])
  const ridge = Math.max(1e-14, Math.max(...diagonal) * 1e-12)
  const factor = cholesky(
    monthlyCovariance.map((row, rowIndex) =>
      row.map((value, columnIndex) => (rowIndex === columnIndex ? value + ridge : value)),
    ),
  )
  if (!factor) {
    return { ...empty, status: 'error', message: 'matrix-not-positive-semidefinite' }
  }

  const weights = groups.map((group) => weightFor(input.allocation, group))
  const expectedMonthly = groups.map((group) =>
    annualToMonthly(byGroup.get(group)?.expectedAnnualReturn ?? 0),
  )
  const series = advancedProjectionSeries(input.baseline, horizon.months, advanced)
  const random = mulberry32(seed)
  const valuesByMonth: number[][] = Array.from({ length: horizon.months }, () => [])
  const finalValues: number[] = []
  const drawdowns: number[] = []

  for (let trial = 0; trial < trials; trial += 1) {
    let value = input.baseline.totals.investableAssetValue
    let peak =
      value + series.nonInvestableValue[0] - series.liabilities[0]
    let worstDrawdown = 0
    for (let month = 1; month <= horizon.months; month += 1) {
      const contribution = contributionForMonth(input.objective, month)
      if (input.objective.contributionTiming === 'beginning_of_month') value += contribution
      const normals = new Array<number>(groups.length)
      for (let index = 0; index < groups.length; index += 1) {
        const u1 = Math.max(random(), 1e-12)
        const u2 = random()
        normals[index] = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
      }
      let portfolioReturn = 0
      for (let row = 0; row < groups.length; row += 1) {
        let correlated = 0
        for (let column = 0; column <= row; column += 1) {
          correlated += factor[row][column] * normals[column]
        }
        portfolioReturn += weights[row] * (expectedMonthly[row] + correlated)
      }
      value *= 1 + Math.max(-0.999, portfolioReturn)
      if (input.objective.contributionTiming === 'end_of_month') value += contribution
      const totalNav =
        value + series.nonInvestableValue[month] - series.liabilities[month]
      peak = Math.max(peak, totalNav)
      if (peak > 0) worstDrawdown = Math.max(worstDrawdown, (peak - totalNav) / peak)
      valuesByMonth[month - 1].push(totalNav)
    }
    finalValues.push(
      value +
        (series.nonInvestableValue.at(-1) ?? 0) -
        (series.liabilities.at(-1) ?? 0),
    )
    drawdowns.push(worstDrawdown)
  }

  const drawdownSorted = [...drawdowns].sort((a, b) => a - b)
  return {
    status: 'ok',
    message: 'ok',
    missing: [],
    trials,
    seed,
    months: horizon.months,
    probabilityOfGoal:
      finalValues.filter((value) => value >= target).length / Math.max(1, trials),
    nominalTargetNav: target,
    finalNav: percentiles(finalValues),
    maxDrawdown: {
      average: drawdowns.reduce((sum, value) => sum + value, 0) / Math.max(1, trials),
      median: quantile(drawdownSorted, 0.5),
      worst: quantile(drawdownSorted, 1),
    },
    points: valuesByMonth.map((values, index) => {
      const sorted = [...values].sort((a, b) => a - b)
      return {
        period: monthLabel(horizon.startDate, index + 1),
        p5: quantile(sorted, 0.05),
        p50: quantile(sorted, 0.5),
        p95: quantile(sorted, 0.95),
      }
    }),
  }
}
