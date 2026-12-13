import { describe, expect, it } from 'vitest'
import {
  buildCovariance,
  concentrationMetrics,
  expectedAnnualReturn,
  isPositiveSemiDefinite,
  optimizeMinimumVariance,
  portfolioVolatility,
  symmetricEigenvalues,
  validateAllocation,
} from '../src/domain/portfolioAllocation'
import { annualToMonthly, illustrativeCorrelations } from '../src/domain/portfolioPlanning'
import {
  ASSET_GROUPS,
  type AssetGroup,
  type AssetGroupAssumption,
  type CorrelationAssumption,
  type PlanningRiskProfile,
} from '../src/domain/types'

function group(
  id: AssetGroup,
  patch: Partial<AssetGroupAssumption> = {},
): AssetGroupAssumption {
  return {
    group: id,
    enabled: true,
    expectedAnnualReturn: null,
    annualVolatility: null,
    minimumWeight: 0,
    maximumWeight: 1,
    liquidity: 'high',
    ...patch,
  }
}

function twoGroups(
  overrides: { cash?: Partial<AssetGroupAssumption>; stocks?: Partial<AssetGroupAssumption> } = {},
): AssetGroupAssumption[] {
  return ASSET_GROUPS.map((id) => {
    if (id === 'cash') {
      return group(id, { expectedAnnualReturn: 0.03, annualVolatility: 0.02, ...overrides.cash })
    }
    if (id === 'stocks') {
      return group(id, { expectedAnnualReturn: 0.1, annualVolatility: 0.2, ...overrides.stocks })
    }
    return group(id, { enabled: false, maximumWeight: 0 })
  })
}

function riskProfile(patch: Partial<PlanningRiskProfile> = {}): PlanningRiskProfile {
  return {
    profile: 'moderate',
    targetAnnualVolatility: 0.15,
    maximumDrawdownTolerance: 0.2,
    minimumLiquidAllocation: 0,
    capitalPreservation: 'medium',
    ...patch,
  }
}

describe('allocation validation', () => {
  it('accepts a complete allocation', () => {
    const result = validateAllocation(
      { cash: 0.4, stocks: 0.6 },
      twoGroups(),
      riskProfile(),
    )
    expect(result.valid).toBe(true)
    expect(result.total).toBeCloseTo(1, 12)
  })

  it('reports a weight total that is not 100%', () => {
    const result = validateAllocation({ cash: 0.4 }, twoGroups(), riskProfile())
    expect(result.issues.map((issue) => issue.code)).toContain('sum-not-one')
  })

  it('rejects a weight on a disabled group', () => {
    const result = validateAllocation(
      { cash: 0.5, stocks: 0.4, gold: 0.1 },
      twoGroups(),
      riskProfile(),
    )
    expect(result.issues.map((issue) => issue.code)).toContain('weight-disabled-group')
  })

  it('enforces minimum and maximum weights', () => {
    const result = validateAllocation(
      { cash: 0.8, stocks: 0.2 },
      twoGroups({ cash: { maximumWeight: 0.5 }, stocks: { minimumWeight: 0.4 } }),
      riskProfile(),
    )
    const codes = result.issues.map((issue) => issue.code)
    expect(codes).toContain('above-maximum')
    expect(codes).toContain('below-minimum')
  })

  it('enforces the minimum liquid allocation', () => {
    const result = validateAllocation(
      { cash: 0.5, stocks: 0.5 },
      twoGroups({ stocks: { liquidity: 'medium' } }),
      riskProfile({ minimumLiquidAllocation: 0.9 }),
    )
    expect(result.issues.map((issue) => issue.code)).toContain('minimum-liquid')
  })

  it('enforces the maximum illiquid allocation', () => {
    const result = validateAllocation(
      { cash: 0.4, stocks: 0.6 },
      twoGroups({ stocks: { liquidity: 'low' } }),
      riskProfile({ maximumIlliquidAllocation: 0.3 }),
    )
    expect(result.issues.map((issue) => issue.code)).toContain('maximum-illiquid')
  })

  it('rejects weights for groups without investable holdings', () => {
    const result = validateAllocation(
      { cash: 0.5, stocks: 0.5 },
      twoGroups(),
      riskProfile(),
      { investableGroups: ['cash'] },
    )
    expect(result.issues.map((issue) => issue.code)).toContain(
      'weight-without-investable-holding',
    )
  })
})

describe('covariance and volatility', () => {
  const correlations: CorrelationAssumption[] = [
    { groupA: 'cash', groupB: 'stocks', correlation: 0.5 },
  ]

  it('builds a symmetric covariance matrix', () => {
    const covariance = buildCovariance(['cash', 'stocks'], twoGroups(), correlations)
    expect(covariance.matrix?.[0][0]).toBeCloseTo(0.0004, 12)
    expect(covariance.matrix?.[0][1]).toBeCloseTo(0.002, 12)
    expect(covariance.matrix?.[1][0]).toBeCloseTo(0.002, 12)
    expect(covariance.matrix?.[1][1]).toBeCloseTo(0.04, 12)
  })

  it('computes portfolio volatility from the covariance matrix', () => {
    const volatility = portfolioVolatility(
      { cash: 0.5, stocks: 0.5 },
      twoGroups(),
      correlations,
    )
    expect(volatility).toBeCloseTo(Math.sqrt(0.0111), 12)
  })

  it('does not calculate volatility without correlations', () => {
    expect(portfolioVolatility({ cash: 0.5, stocks: 0.5 }, twoGroups(), [])).toBeNull()
  })

  it('reports missing pairs instead of assuming zero', () => {
    const covariance = buildCovariance(['cash', 'stocks'], twoGroups(), [])
    expect(covariance.matrix).toBeNull()
    expect(covariance.missing).toContain('cash|stocks')
  })

  it('detects a matrix that is not positive semi-definite', () => {
    expect(isPositiveSemiDefinite([[1, 2], [2, 1]])).toBe(false)
    expect(isPositiveSemiDefinite([[1, 0.5], [0.5, 1]])).toBe(true)
    const eigenvalues = symmetricEigenvalues([[1, 2], [2, 1]]).sort((a, b) => a - b)
    expect(eigenvalues[0]).toBeCloseTo(-1, 10)
    expect(eigenvalues[1]).toBeCloseTo(3, 10)
  })

  it('computes the arithmetic expected return', () => {
    expect(expectedAnnualReturn({ cash: 0.5, stocks: 0.5 }, twoGroups())).toBeCloseTo(
      0.065,
      12,
    )
  })

  it('provides a complete illustrative correlation preset', () => {
    const preset = illustrativeCorrelations()
    expect(preset).toHaveLength(15)
    expect(new Set(preset.map((entry) => `${entry.groupA}|${entry.groupB}`)).size).toBe(15)
  })
})

describe('minimum-variance optimizer', () => {
  const correlations: CorrelationAssumption[] = [
    { groupA: 'cash', groupB: 'stocks', correlation: 0 },
  ]

  it('returns feasible weights that sum to one', () => {
    const result = optimizeMinimumVariance({
      assumptions: twoGroups(),
      correlations,
      riskProfile: riskProfile(),
      requiredMonthlyReturn: null,
    })
    expect(result.status).toBe('feasible')
    expect(result.weights).not.toBeNull()
    const total = Object.values(result.weights ?? {}).reduce((sum, value) => sum + value, 0)
    expect(total).toBeCloseTo(1, 8)
    // Cash has the lowest variance, so the minimum-variance portfolio is cash-heavy.
    expect(result.weights?.stocks ?? 0).toBeLessThan(result.weights?.cash ?? 1)
  })

  it('raises stock weight to meet a required return', () => {
    const base = optimizeMinimumVariance({
      assumptions: twoGroups(),
      correlations,
      riskProfile: riskProfile(),
      requiredMonthlyReturn: null,
    })
    const constrained = optimizeMinimumVariance({
      assumptions: twoGroups(),
      correlations,
      riskProfile: riskProfile(),
      requiredMonthlyReturn: annualToMonthly(0.08),
    })
    expect(constrained.status).toBe('feasible')
    expect(constrained.weights?.stocks ?? 0).toBeGreaterThan(base.weights?.stocks ?? 0)
  })

  it('reports infeasible bounds honestly', () => {
    const result = optimizeMinimumVariance({
      assumptions: twoGroups({
        cash: { minimumWeight: 0.8 },
        stocks: { minimumWeight: 0.8 },
      }),
      correlations,
      riskProfile: riskProfile(),
      requiredMonthlyReturn: null,
    })
    expect(result.status).toBe('infeasible')
    expect(result.message).toBe('infeasible-bounds')
  })

  it('reports an unreachable required return', () => {
    const result = optimizeMinimumVariance({
      assumptions: twoGroups(),
      correlations,
      riskProfile: riskProfile(),
      requiredMonthlyReturn: 0.2,
    })
    expect(result.status).toBe('infeasible')
    expect(result.message).toBe('infeasible-return-target')
  })

  it('reports infeasible constraints instead of relaxing them', () => {
    const result = optimizeMinimumVariance({
      assumptions: twoGroups(),
      correlations,
      riskProfile: riskProfile({ minimumLiquidAllocation: 1.1 }),
      requiredMonthlyReturn: null,
    })
    expect(result.status).toBe('infeasible')
    expect(result.message).toBe('infeasible-constraints')
  })

  it('requires correlations before optimizing', () => {
    const result = optimizeMinimumVariance({
      assumptions: twoGroups(),
      correlations: [],
      riskProfile: riskProfile(),
      requiredMonthlyReturn: null,
    })
    expect(result.status).toBe('error')
    expect(result.message).toBe('missing-correlations')
  })

  it('requires returns for enabled groups', () => {
    const result = optimizeMinimumVariance({
      assumptions: twoGroups({ stocks: { expectedAnnualReturn: null } }),
      correlations,
      riskProfile: riskProfile(),
      requiredMonthlyReturn: null,
    })
    expect(result.status).toBe('error')
    expect(result.message).toBe('missing-return-assumptions')
  })
})

describe('concentration', () => {
  it('computes HHI and the largest group', () => {
    const metrics = concentrationMetrics({ cash: 0.6, stocks: 0.3, gold: 0.1 })
    expect(metrics.hhi).toBeCloseTo(0.46, 12)
    expect(metrics.largestGroup).toBe('cash')
    expect(metrics.largestWeight).toBeCloseTo(0.6, 12)
    expect(metrics.groupsWithWeight).toBe(3)
  })
})
