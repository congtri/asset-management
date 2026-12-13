import {
  ASSET_GROUPS,
  type AssetGroup,
  type AssetGroupAssumption,
  type CorrelationAssumption,
  type PortfolioBaseline,
} from './types'
import { buildCovariance } from './portfolioAllocation'

export interface GroupStress {
  group: AssetGroup
  shock: number
  baselineValue: number
  stressedValue: number
  impact: number
}

export interface StressTestResult {
  totalAssets: number
  stressedTotalAssets: number
  totalLiabilities: number
  totalNav: number
  stressedTotalNav: number
  impact: number
  groups: GroupStress[]
}

/**
 * Group-level hypothetical shock. Liabilities stay unchanged in the MVP.
 * This is a scenario calculation, never a probabilistic loss estimate.
 */
export function stressTestBaseline(
  baseline: PortfolioBaseline,
  shocks: Partial<Record<AssetGroup, number>>,
): StressTestResult {
  const groups: GroupStress[] = []
  let totalAssets = 0
  let stressedTotalAssets = 0

  for (const group of ASSET_GROUPS) {
    const shock = shocks[group]
    if (shock !== undefined && (!Number.isFinite(shock) || shock < -1)) {
      throw new RangeError('A stress shock must be a finite value of at least -100%.')
    }
    const baselineValue = baseline.assets
      .filter((asset) => asset.group === group)
      .reduce((sum, asset) => sum + asset.value, 0)
    const stressedValue =
      shock === undefined ? baselineValue : baselineValue * (1 + shock)
    totalAssets += baselineValue
    stressedTotalAssets += stressedValue
    groups.push({
      group,
      shock: shock ?? 0,
      baselineValue,
      stressedValue,
      impact: stressedValue - baselineValue,
    })
  }

  const totalLiabilities = baseline.totals.totalLiabilities
  const totalNav = totalAssets - totalLiabilities
  const stressedTotalNav = stressedTotalAssets - totalLiabilities

  return {
    totalAssets,
    stressedTotalAssets,
    totalLiabilities,
    totalNav,
    stressedTotalNav,
    impact: stressedTotalNav - totalNav,
    groups,
  }
}

export interface LiquidityAnalysis {
  investableShareOfAssets: number | null
  liquidShareOfAssets: number | null
  liquidShareOfInvestable: number | null
  nonInvestableShareOfAssets: number | null
}

export function liquidityAnalysis(baseline: PortfolioBaseline): LiquidityAnalysis {
  const { totalAssets, investableAssetValue, liquidAssetValue, nonInvestableAssetValue } =
    baseline.totals
  if (totalAssets <= 0) {
    return {
      investableShareOfAssets: null,
      liquidShareOfAssets: null,
      liquidShareOfInvestable: null,
      nonInvestableShareOfAssets: null,
    }
  }
  return {
    investableShareOfAssets: investableAssetValue / totalAssets,
    liquidShareOfAssets: liquidAssetValue / totalAssets,
    liquidShareOfInvestable:
      investableAssetValue > 0 ? liquidAssetValue / investableAssetValue : null,
    nonInvestableShareOfAssets: nonInvestableAssetValue / totalAssets,
  }
}

export interface RiskAvailability {
  available: boolean
  missing: string[]
}

export function volatilityAvailability(
  groups: readonly AssetGroup[],
  assumptions: readonly AssetGroupAssumption[],
  correlations: readonly CorrelationAssumption[],
): RiskAvailability {
  const covariance = buildCovariance(groups, assumptions, correlations)
  return { available: covariance.matrix !== null, missing: covariance.missing }
}
