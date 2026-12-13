import {
  ASSET_GROUPS,
  type AssetGroup,
  type AssetGroupAssumption,
  type CorrelationAssumption,
  type PlanningRiskProfile,
} from './types'
import {
  annualToMonthly,
  canonicalPair,
  correlationValue,
  pairKey,
} from './portfolioPlanning'

export const WEIGHT_TOLERANCE = 1e-6
export const MATRIX_TOLERANCE = 1e-8
const SOLVER_TOLERANCE = 1e-8

export type AllocationIssueCode =
  | 'weight-out-of-range'
  | 'weight-disabled-group'
  | 'weight-without-investable-holding'
  | 'sum-not-one'
  | 'below-minimum'
  | 'above-maximum'
  | 'minimum-liquid'
  | 'maximum-illiquid'

export interface AllocationIssue {
  code: AllocationIssueCode
  group?: AssetGroup
}

export interface AllocationValidation {
  valid: boolean
  total: number
  issues: AllocationIssue[]
}

export function weightFor(
  allocation: Partial<Record<AssetGroup, number>>,
  group: AssetGroup,
): number {
  const weight = allocation[group]
  return typeof weight === 'number' && Number.isFinite(weight) ? weight : 0
}

export function totalWeight(allocation: Partial<Record<AssetGroup, number>>): number {
  return ASSET_GROUPS.reduce((sum, group) => sum + weightFor(allocation, group), 0)
}

export function assignWeights(
  entries: Array<{ group: AssetGroup; weight: number }>,
): Partial<Record<AssetGroup, number>> {
  const allocation: Partial<Record<AssetGroup, number>> = {}
  for (const entry of entries) {
    if (Math.abs(entry.weight) > 1e-9) allocation[entry.group] = entry.weight
  }
  return allocation
}

export interface ValidateAllocationOptions {
  /** Groups that actually hold investable assets in the selected baseline. */
  investableGroups?: Iterable<AssetGroup>
}

export function validateAllocation(
  allocation: Partial<Record<AssetGroup, number>>,
  assumptions: readonly AssetGroupAssumption[],
  riskProfile: PlanningRiskProfile,
  options: ValidateAllocationOptions = {},
): AllocationValidation {
  const issues: AllocationIssue[] = []
  const byGroup = new Map(assumptions.map((entry) => [entry.group, entry]))
  const investable = options.investableGroups
    ? new Set<AssetGroup>(options.investableGroups)
    : null

  for (const group of ASSET_GROUPS) {
    const weight = weightFor(allocation, group)
    if (weight < 0 || weight > 1 || !Number.isFinite(weight)) {
      issues.push({ code: 'weight-out-of-range', group })
      continue
    }
    const assumption = byGroup.get(group)
    if (!assumption) continue
    if (!assumption.enabled && weight > WEIGHT_TOLERANCE) {
      issues.push({ code: 'weight-disabled-group', group })
    }
    if (investable && weight > WEIGHT_TOLERANCE && !investable.has(group)) {
      issues.push({ code: 'weight-without-investable-holding', group })
    }
    if (weight + WEIGHT_TOLERANCE < assumption.minimumWeight) {
      issues.push({ code: 'below-minimum', group })
    }
    if (weight - WEIGHT_TOLERANCE > assumption.maximumWeight) {
      issues.push({ code: 'above-maximum', group })
    }
  }

  const total = totalWeight(allocation)
  if (Math.abs(total - 1) > WEIGHT_TOLERANCE) {
    issues.push({ code: 'sum-not-one' })
  }

  const liquidWeight = ASSET_GROUPS.reduce(
    (sum, group) =>
      sum + (byGroup.get(group)?.liquidity === 'high' ? weightFor(allocation, group) : 0),
    0,
  )
  if (
    riskProfile.minimumLiquidAllocation > 0 &&
    liquidWeight + WEIGHT_TOLERANCE < riskProfile.minimumLiquidAllocation
  ) {
    issues.push({ code: 'minimum-liquid' })
  }

  if (riskProfile.maximumIlliquidAllocation !== undefined) {
    const illiquidWeight = ASSET_GROUPS.reduce(
      (sum, group) =>
        sum + (byGroup.get(group)?.liquidity === 'low' ? weightFor(allocation, group) : 0),
      0,
    )
    if (illiquidWeight - WEIGHT_TOLERANCE > riskProfile.maximumIlliquidAllocation) {
      issues.push({ code: 'maximum-illiquid' })
    }
  }

  return { valid: issues.length === 0, total, issues }
}

export interface CovarianceResult {
  groups: AssetGroup[]
  matrix: number[][] | null
  missing: string[]
}

export function buildCovariance(
  groups: readonly AssetGroup[],
  assumptions: readonly AssetGroupAssumption[],
  correlations: readonly CorrelationAssumption[],
): CovarianceResult {
  const byGroup = new Map(assumptions.map((entry) => [entry.group, entry]))
  const missing: string[] = []
  for (const group of groups) {
    const assumption = byGroup.get(group)
    if (!assumption || assumption.annualVolatility === null) missing.push(group)
  }
  for (let i = 0; i < groups.length; i += 1) {
    for (let j = i + 1; j < groups.length; j += 1) {
      const value = correlationValue(correlations, groups[i], groups[j])
      if (value === null) missing.push(pairKey(groups[i], groups[j]))
    }
  }
  if (missing.length > 0) return { groups: [...groups], matrix: null, missing }

  const matrix = groups.map((rowGroup) =>
    groups.map((columnGroup) => {
      if (rowGroup === columnGroup) {
        const volatility = byGroup.get(rowGroup)?.annualVolatility ?? 0
        return volatility * volatility
      }
      const correlation = correlationValue(correlations, rowGroup, columnGroup) ?? 0
      const rowVolatility = byGroup.get(rowGroup)?.annualVolatility ?? 0
      const columnVolatility = byGroup.get(columnGroup)?.annualVolatility ?? 0
      return rowVolatility * columnVolatility * correlation
    }),
  )
  return { groups: [...groups], matrix, missing: [] }
}

/** Cyclic Jacobi eigenvalues for a small symmetric matrix. */
export function symmetricEigenvalues(input: readonly number[][]): number[] {
  const n = input.length
  const matrix = input.map((row) => [...row])
  for (let sweep = 0; sweep < 100; sweep += 1) {
    let offDiagonal = 0
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) offDiagonal += matrix[i][j] ** 2
    }
    if (offDiagonal <= 1e-22) break
    for (let p = 0; p < n - 1; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        const value = matrix[p][q]
        if (Math.abs(value) < 1e-18) continue
        const theta = (matrix[q][q] - matrix[p][p]) / (2 * value)
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1))
        const c = 1 / Math.sqrt(t * t + 1)
        const s = t * c
        for (let k = 0; k < n; k += 1) {
          const a = matrix[k][p]
          const b = matrix[k][q]
          matrix[k][p] = c * a - s * b
          matrix[k][q] = s * a + c * b
        }
        for (let k = 0; k < n; k += 1) {
          const a = matrix[p][k]
          const b = matrix[q][k]
          matrix[p][k] = c * a - s * b
          matrix[q][k] = s * a + c * b
        }
      }
    }
  }
  return matrix.map((row, index) => row[index])
}

export function isPositiveSemiDefinite(
  matrix: readonly number[][],
  tolerance = MATRIX_TOLERANCE,
): boolean {
  if (matrix.length === 0) return false
  if (matrix.some((row) => row.length !== matrix.length)) return false
  for (let i = 0; i < matrix.length; i += 1) {
    for (let j = 0; j < matrix.length; j += 1) {
      if (!Number.isFinite(matrix[i][j])) return false
      if (Math.abs(matrix[i][j] - matrix[j][i]) > tolerance) return false
    }
  }
  const eigenvalues = symmetricEigenvalues(matrix)
  const scale = Math.max(1, ...eigenvalues.map((value) => Math.abs(value)))
  return eigenvalues.every((value) => value >= -tolerance * scale)
}

function dot(
  left: readonly number[],
  right: readonly number[],
): number {
  let sum = 0
  for (let i = 0; i < left.length; i += 1) sum += left[i] * right[i]
  return sum
}

export function quadraticForm(
  weights: readonly number[],
  matrix: readonly number[][],
): number {
  let total = 0
  for (let i = 0; i < weights.length; i += 1) {
    for (let j = 0; j < weights.length; j += 1) {
      total += weights[i] * matrix[i][j] * weights[j]
    }
  }
  return total
}

export function portfolioVolatility(
  allocation: Partial<Record<AssetGroup, number>>,
  assumptions: readonly AssetGroupAssumption[],
  correlations: readonly CorrelationAssumption[],
): number | null {
  const groups = ASSET_GROUPS.filter((group) => weightFor(allocation, group) > 0)
  if (groups.length === 0) return null
  const covariance = buildCovariance(groups, assumptions, correlations)
  if (!covariance.matrix) return null
  if (!isPositiveSemiDefinite(covariance.matrix)) return null
  const weights = groups.map((group) => weightFor(allocation, group))
  const variance = quadraticForm(weights, covariance.matrix)
  if (!Number.isFinite(variance) || variance < 0) return null
  return Math.sqrt(variance)
}

export interface RiskContribution {
  group: AssetGroup
  weight: number
  contribution: number
  share: number
}

export function riskContributions(
  allocation: Partial<Record<AssetGroup, number>>,
  assumptions: readonly AssetGroupAssumption[],
  correlations: readonly CorrelationAssumption[],
): RiskContribution[] | null {
  const groups = ASSET_GROUPS.filter((group) => weightFor(allocation, group) > 0)
  if (groups.length === 0) return null
  const covariance = buildCovariance(groups, assumptions, correlations)
  if (!covariance.matrix || !isPositiveSemiDefinite(covariance.matrix)) return null
  const weights = groups.map((group) => weightFor(allocation, group))
  const variance = quadraticForm(weights, covariance.matrix)
  if (!Number.isFinite(variance) || variance <= 0) return null
  return groups.map((group, index) => {
    const marginal = covariance.matrix?.[index].reduce(
      (sum, value, other) => sum + value * weights[other],
      0,
    ) ?? 0
    const contribution = weights[index] * marginal
    return {
      group,
      weight: weights[index],
      contribution,
      share: contribution / variance,
    }
  })
}

export function expectedAnnualReturn(
  allocation: Partial<Record<AssetGroup, number>>,
  assumptions: readonly AssetGroupAssumption[],
): number | null {
  const byGroup = new Map(assumptions.map((entry) => [entry.group, entry]))
  let total = 0
  for (const group of ASSET_GROUPS) {
    const weight = weightFor(allocation, group)
    if (weight <= 0) continue
    const expected = byGroup.get(group)?.expectedAnnualReturn
    if (expected === null || expected === undefined) return null
    total += weight * expected
  }
  return total
}

/** Return actually applied month by month in projections. */
export function monthlyPortfolioReturn(
  allocation: Partial<Record<AssetGroup, number>>,
  returns: Partial<Record<AssetGroup, number>>,
): number | null {
  let total = 0
  for (const group of ASSET_GROUPS) {
    const weight = weightFor(allocation, group)
    if (weight <= 0) continue
    const annual = returns[group]
    if (annual === undefined || !Number.isFinite(annual) || annual <= -1) return null
    total += weight * annualToMonthly(annual)
  }
  return total
}

export interface ConcentrationMetrics {
  hhi: number
  largestWeight: number
  largestGroup: AssetGroup | null
  groupsWithWeight: number
}

export function concentrationMetrics(
  allocation: Partial<Record<AssetGroup, number>>,
): ConcentrationMetrics {
  let hhi = 0
  let largestWeight = 0
  let largestGroup: AssetGroup | null = null
  let groupsWithWeight = 0
  for (const group of ASSET_GROUPS) {
    const weight = Math.max(0, weightFor(allocation, group))
    if (weight > 0) groupsWithWeight += 1
    hhi += weight * weight
    if (weight > largestWeight) {
      largestWeight = weight
      largestGroup = group
    }
  }
  return { hhi, largestWeight, largestGroup, groupsWithWeight }
}

export type OptimizationMessage =
  | 'ok'
  | 'no-investable-holdings'
  | 'no-enabled-groups'
  | 'missing-return-assumptions'
  | 'missing-volatility-assumptions'
  | 'missing-correlations'
  | 'matrix-not-positive-semidefinite'
  | 'infeasible-bounds'
  | 'infeasible-return-target'
  | 'infeasible-constraints'
  | 'solver-failed'

export interface OptimizationInput {
  assumptions: readonly AssetGroupAssumption[]
  correlations: readonly CorrelationAssumption[]
  riskProfile: PlanningRiskProfile
  requiredMonthlyReturn: number | null
  investableGroups?: Iterable<AssetGroup>
}

export interface OptimizationResult {
  status: 'feasible' | 'infeasible' | 'error'
  weights: Partial<Record<AssetGroup, number>> | null
  message: OptimizationMessage
  missing: string[]
  iterations: number
  annualVolatility: number | null
  expectedAnnualReturn: number | null
}

interface LinearConstraint {
  coefficients: number[]
  minimum: number
}

function solveLinearSystem(
  matrix: number[][],
  vector: number[],
): number[] | null {
  const size = vector.length
  const augmented = matrix.map((row, index) => [...row, vector[index]])
  for (let column = 0; column < size; column += 1) {
    let pivot = column
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(augmented[row][column]) > Math.abs(augmented[pivot][column])) {
        pivot = row
      }
    }
    if (Math.abs(augmented[pivot][column]) < 1e-12) return null
    if (pivot !== column) {
      const swap = augmented[pivot]
      augmented[pivot] = augmented[column]
      augmented[column] = swap
    }
    const divisor = augmented[column][column]
    for (let row = column + 1; row < size; row += 1) {
      const factor = augmented[row][column] / divisor
      if (factor === 0) continue
      for (let k = column; k <= size; k += 1) {
        augmented[row][k] -= factor * augmented[column][k]
      }
    }
  }
  const solution = new Array<number>(size).fill(0)
  for (let row = size - 1; row >= 0; row -= 1) {
    let sum = augmented[row][size]
    for (let column = row + 1; column < size; column += 1) {
      sum -= augmented[row][column] * solution[column]
    }
    const divisor = augmented[row][row]
    if (Math.abs(divisor) < 1e-12) return null
    solution[row] = sum / divisor
  }
  return solution.every((value) => Number.isFinite(value)) ? solution : null
}

/**
 * Minimum-variance allocation under equality, box, return and liquidity
 * constraints. The problem has at most six variables, so the solver enumerates
 * active-set combinations and solves the resulting KKT systems exactly. That
 * keeps infeasibility detection honest without adding a numeric dependency.
 */
export function optimizeMinimumVariance(input: OptimizationInput): OptimizationResult {
  const investable = input.investableGroups
    ? new Set<AssetGroup>(input.investableGroups)
    : null
  if (investable && investable.size === 0) {
    return {
      status: 'error',
      weights: null,
      message: 'no-investable-holdings',
      missing: [],
      iterations: 0,
      annualVolatility: null,
      expectedAnnualReturn: null,
    }
  }
  const candidates = input.assumptions.filter(
    (entry) =>
      entry.enabled &&
      (!investable || investable.has(entry.group)) &&
      (entry.maximumWeight > 0 || entry.minimumWeight > 0),
  )
  if (candidates.length === 0) {
    return {
      status: 'error',
      weights: null,
      message: 'no-enabled-groups',
      missing: [],
      iterations: 0,
      annualVolatility: null,
      expectedAnnualReturn: null,
    }
  }

  const missingReturns = candidates
    .filter((entry) => entry.expectedAnnualReturn === null)
    .map((entry) => entry.group)
  if (missingReturns.length > 0) {
    return {
      status: 'error',
      weights: null,
      message: 'missing-return-assumptions',
      missing: missingReturns,
      iterations: 0,
      annualVolatility: null,
      expectedAnnualReturn: null,
    }
  }

  const groups = candidates.map((entry) => entry.group)
  const covariance = buildCovariance(groups, input.assumptions, input.correlations)
  if (!covariance.matrix) {
    const missingVolatility = covariance.missing.filter(
      (key) => !key.includes('|') && groups.includes(key as AssetGroup),
    )
    return {
      status: 'error',
      weights: null,
      message:
        missingVolatility.length > 0
          ? 'missing-volatility-assumptions'
          : 'missing-correlations',
      missing: covariance.missing,
      iterations: 0,
      annualVolatility: null,
      expectedAnnualReturn: null,
    }
  }
  if (!isPositiveSemiDefinite(covariance.matrix)) {
    return {
      status: 'error',
      weights: null,
      message: 'matrix-not-positive-semidefinite',
      missing: [],
      iterations: 0,
      annualVolatility: null,
      expectedAnnualReturn: null,
    }
  }

  const n = groups.length
  const lower = candidates.map((entry) => Math.max(0, entry.minimumWeight))
  const upper = candidates.map((entry) => Math.min(1, entry.maximumWeight))
  if (lower.some((value, index) => value > upper[index] + SOLVER_TOLERANCE)) {
    return infeasible('infeasible-bounds')
  }
  const lowerSum = lower.reduce((sum, value) => sum + value, 0)
  const upperSum = upper.reduce((sum, value) => sum + value, 0)
  if (lowerSum > 1 + SOLVER_TOLERANCE || upperSum < 1 - SOLVER_TOLERANCE) {
    return infeasible('infeasible-bounds')
  }

  const constraints: LinearConstraint[] = []
  const returns = candidates.map((entry) => annualToMonthly(entry.expectedAnnualReturn ?? 0))
  if (input.requiredMonthlyReturn !== null) {
    constraints.push({
      coefficients: returns,
      minimum: input.requiredMonthlyReturn,
    })
    const maxReturn = returns.reduce(
      (sum, value, index) => sum + value * upper[index],
      0,
    )
    const minReturn = returns.reduce(
      (sum, value, index) => sum + value * lower[index],
      0,
    )
    const target = input.requiredMonthlyReturn
    if (target > maxReturn + SOLVER_TOLERANCE || target < minReturn - SOLVER_TOLERANCE) {
      // A target above the achievable return is infeasible; a target below the
      // minimum achievable return is automatically satisfied, so drop it.
      if (target > maxReturn + SOLVER_TOLERANCE) return infeasible('infeasible-return-target')
    }
    if (target <= minReturn + SOLVER_TOLERANCE) constraints.pop()
  }

  if (input.riskProfile.minimumLiquidAllocation > 0) {
    constraints.push({
      coefficients: candidates.map((entry) =>
        entry.liquidity === 'high' ? 1 : 0,
      ),
      minimum: input.riskProfile.minimumLiquidAllocation,
    })
  }
  if (
    input.riskProfile.maximumIlliquidAllocation !== undefined &&
    input.riskProfile.maximumIlliquidAllocation !== null
  ) {
    constraints.push({
      coefficients: candidates.map((entry) => (entry.liquidity === 'low' ? -1 : 0)),
      minimum: -input.riskProfile.maximumIlliquidAllocation,
    })
  }

  const activeCount = constraints.length
  const maskCount = 1 << activeCount
  const stateCount = 3 ** n

  // Tiny ridge keeps the KKT system solvable when the covariance is singular.
  const trace = covariance.matrix.reduce((sum, row, index) => sum + row[index], 0)
  const ridge = 1e-10 * Math.max(1, trace)
  const sigma = covariance.matrix.map((row, rowIndex) =>
    row.map((value, columnIndex) =>
      rowIndex === columnIndex ? value + ridge : value,
    ),
  )

  let bestWeights: number[] | null = null
  let bestObjective = Number.POSITIVE_INFINITY
  let iterations = 0

  for (let state = 0; state < stateCount; state += 1) {
    const states: number[] = []
    let cursor = state
    for (let index = 0; index < n; index += 1) {
      states.push(cursor % 3)
      cursor = Math.floor(cursor / 3)
    }
    const fixed: number[] = []
    const free: number[] = []
    for (let index = 0; index < n; index += 1) {
      if (states[index] === 0) free.push(index)
      else fixed.push(index)
    }
    const fixedValue = new Array<number>(n).fill(0)
    for (const index of fixed) {
      fixedValue[index] = states[index] === 1 ? lower[index] : upper[index]
    }
    const fixedSum = fixed.reduce((sum, index) => sum + fixedValue[index], 0)

    for (let mask = 0; mask < maskCount; mask += 1) {
      iterations += 1
      const rows: number[][] = []
      const rhs: number[] = []

      rows.push(free.map(() => 1))
      rhs.push(1 - fixedSum)

      for (let constraintIndex = 0; constraintIndex < activeCount; constraintIndex += 1) {
        if ((mask & (1 << constraintIndex)) === 0) continue
        const constraint = constraints[constraintIndex]
        let value = constraint.minimum
        for (const index of fixed) {
          value -= constraint.coefficients[index] * fixedValue[index]
        }
        rows.push(free.map((index) => constraint.coefficients[index]))
        rhs.push(value)
      }

      const k = rows.length
      const freeCount = free.length
      const size = freeCount + k
      if (freeCount === 0) {
        const candidate = [...fixedValue]
        const objective = 0.5 * quadraticForm(candidate, sigma)
        if (
          objective < bestObjective &&
          isPrimalFeasible(candidate, lower, upper, constraints)
        ) {
          bestWeights = candidate
          bestObjective = objective
        }
        continue
      }

      const kkt: number[][] = Array.from({ length: size }, () =>
        new Array<number>(size).fill(0),
      )
      const vector = new Array<number>(size).fill(0)
      for (let row = 0; row < freeCount; row += 1) {
        const rowIndex = free[row]
        for (let column = 0; column < freeCount; column += 1) {
          kkt[row][column] = sigma[rowIndex][free[column]]
        }
        for (let constraintIndex = 0; constraintIndex < k; constraintIndex += 1) {
          kkt[row][freeCount + constraintIndex] = rows[constraintIndex][row]
        }
      }
      for (let constraintIndex = 0; constraintIndex < k; constraintIndex += 1) {
        for (let column = 0; column < freeCount; column += 1) {
          kkt[freeCount + constraintIndex][column] = rows[constraintIndex][column]
        }
        vector[freeCount + constraintIndex] = rhs[constraintIndex]
      }

      const solution = solveLinearSystem(kkt, vector)
      if (!solution) continue
      const candidate = [...fixedValue]
      for (let index = 0; index < freeCount; index += 1) {
        candidate[free[index]] = solution[index]
      }
      if (!isPrimalFeasible(candidate, lower, upper, constraints)) continue
      const objective = 0.5 * quadraticForm(candidate, sigma)
      if (objective < bestObjective) {
        bestObjective = objective
        bestWeights = candidate
      }
    }
  }

  if (!bestWeights) return infeasible('infeasible-constraints')

  const weights: Partial<Record<AssetGroup, number>> = {}
  groups.forEach((group, index) => {
    const weight = bestWeights?.[index] ?? 0
    if (Math.abs(weight) > 1e-9) weights[group] = weight
  })

  const volatility =
    bestWeights && quadraticForm(bestWeights, covariance.matrix) >= 0
      ? Math.sqrt(Math.max(0, quadraticForm(bestWeights, covariance.matrix)))
      : null
  const expected = candidates.reduce(
    (sum, entry, index) =>
      sum + (bestWeights?.[index] ?? 0) * (entry.expectedAnnualReturn ?? 0),
    0,
  )

  return {
    status: 'feasible',
    weights,
    message: 'ok',
    missing: [],
    iterations,
    annualVolatility: volatility,
    expectedAnnualReturn: expected,
  }
}

function infeasible(message: OptimizationMessage): OptimizationResult {
  return {
    status: 'infeasible',
    weights: null,
    message,
    missing: [],
    iterations: 0,
    annualVolatility: null,
    expectedAnnualReturn: null,
  }
}

function isPrimalFeasible(
  candidate: readonly number[],
  lower: readonly number[],
  upper: readonly number[],
  constraints: readonly LinearConstraint[],
): boolean {
  let sum = 0
  for (let index = 0; index < candidate.length; index += 1) {
    const value = candidate[index]
    if (!Number.isFinite(value)) return false
    if (value < lower[index] - SOLVER_TOLERANCE) return false
    if (value > upper[index] + SOLVER_TOLERANCE) return false
    sum += value
  }
  if (Math.abs(sum - 1) > 1e-7) return false
  for (const constraint of constraints) {
    if (dot(constraint.coefficients, candidate) < constraint.minimum - 1e-7) {
      return false
    }
  }
  return true
}

export function allocationToArray(
  allocation: Partial<Record<AssetGroup, number>>,
): number[] {
  return ASSET_GROUPS.map((group) => weightFor(allocation, group))
}

export function correlationKey(a: AssetGroup, b: AssetGroup): string {
  const [first, second] = canonicalPair(a, b)
  return `${first}|${second}`
}
