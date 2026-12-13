import {
  ASSET_GROUPS,
  type AssetGroup,
  type PortfolioAction,
  type PortfolioBaseline,
} from './types'
import { weightFor } from './portfolioAllocation'

export type RebalanceMode = 'immediate' | 'gradual' | 'contribution'

export interface RebalanceInput {
  baseline: PortfolioBaseline
  allocation: Partial<Record<AssetGroup, number>>
  mode?: RebalanceMode
  /** Number of months used by gradual rebalancing. */
  months?: number
  /** External monthly contribution used by contribution-based rebalancing. */
  monthlyContribution?: number
  /** Absolute VND difference treated as a hold. */
  holdThreshold?: number
  /** Tax rate applied to sell amounts as a decimal fraction. */
  taxRate?: number
}

export interface ContributionAllocation {
  group: AssetGroup
  amount: number
  gap: number
}

export interface RebalancePlan {
  mode: RebalanceMode
  totalInvestableValue: number
  actions: PortfolioAction[]
  /** Per-period actions for gradual rebalancing. */
  perPeriodActions?: PortfolioAction[]
  /** Where the monthly contribution goes in contribution-based mode. */
  contributionActions?: ContributionAllocation[]
  unallocatedContribution?: number
  months?: number
  monthlyContribution?: number
  taxRate?: number
  totalEstimatedTax?: number
}

function currentInvestableByGroup(
  baseline: PortfolioBaseline,
): Record<AssetGroup, number> {
  const values = Object.fromEntries(
    ASSET_GROUPS.map((group) => [group, 0]),
  ) as Record<AssetGroup, number>
  for (const asset of baseline.assets) {
    if (!asset.investable) continue
    values[asset.group] += asset.value
  }
  return values
}

function actionOf(adjustment: number, threshold: number): PortfolioAction['action'] {
  if (adjustment > threshold) return 'buy'
  if (adjustment < -threshold) return 'sell'
  return 'hold'
}

/**
 * Group-level action plan. It never executes trades and never creates ledger
 * records; internal transfers are not external contributions.
 */
export function buildRebalancePlan(input: RebalanceInput): RebalancePlan {
  const mode = input.mode ?? 'immediate'
  const months = Math.max(1, Math.round(input.months ?? 12))
  const monthlyContribution = Math.max(0, input.monthlyContribution ?? 0)
  const threshold = Math.max(0, input.holdThreshold ?? 1)
  const current = currentInvestableByGroup(input.baseline)
  const totalInvestableValue = ASSET_GROUPS.reduce(
    (sum, group) => sum + current[group],
    0,
  )

  const taxRate = Math.max(0, input.taxRate ?? 0)
  const actions: PortfolioAction[] = ASSET_GROUPS.map((group) => {
    const currentInvestableValue = current[group]
    const targetWeight = weightFor(input.allocation, group)
    const targetValue = totalInvestableValue * targetWeight
    const adjustmentValue = targetValue - currentInvestableValue
    const action = actionOf(adjustmentValue, threshold)
    const estimatedTax = action === 'sell' ? Math.abs(adjustmentValue) * taxRate : 0
    return {
      group,
      currentInvestableValue,
      currentWeight:
        totalInvestableValue > 0 ? currentInvestableValue / totalInvestableValue : 0,
      targetValue,
      targetWeight,
      adjustmentValue,
      action,
      estimatedTax,
      netAdjustmentValue: adjustmentValue - estimatedTax,
    }
  })

  const plan: RebalancePlan = {
    mode,
    totalInvestableValue,
    actions,
    ...(taxRate > 0
      ? {
          taxRate,
          totalEstimatedTax: actions.reduce((sum, action) => sum + (action.estimatedTax ?? 0), 0),
        }
      : {}),
  }

  if (mode === 'gradual') {
    plan.months = months
    plan.perPeriodActions = actions.map((action) => {
      const perPeriod = action.adjustmentValue / months
      return {
        ...action,
        adjustmentValue: perPeriod,
        action: actionOf(perPeriod, threshold),
      }
    })
  }

  if (mode === 'contribution') {
    plan.months = months
    plan.monthlyContribution = monthlyContribution
    const underweight = actions
      .filter((action) => action.adjustmentValue > 0)
      .map((action) => ({ group: action.group, gap: action.adjustmentValue }))
    const totalGap = underweight.reduce((sum, entry) => sum + entry.gap, 0)
    const spending = Math.min(monthlyContribution, totalGap)
    const contributionActions: ContributionAllocation[] =
      totalGap > 0
        ? underweight.map((entry) => ({
            group: entry.group,
            amount: (spending * entry.gap) / totalGap,
            gap: entry.gap,
          }))
        : []
    plan.contributionActions = contributionActions
    plan.unallocatedContribution = monthlyContribution - spending
  }

  return plan
}

export interface SecurityAllocation {
  key: string
  label: string
  currentValue: number
  targetValue: number
  adjustmentValue: number
  action: PortfolioAction['action']
}

export interface StockLevelPlan {
  currentStocksValue: number
  targetStocksValue: number
  securities: SecurityAllocation[]
}

/**
 * Informational ticker split inside the stocks group. It keeps the current
 * holding proportions and never proposes individual trade sizes.
 */
export function stockLevelAllocation(
  baseline: PortfolioBaseline,
  allocation: Partial<Record<AssetGroup, number>>,
  holdThreshold = 1,
): StockLevelPlan {
  const holdings = new Map<string, { label: string; value: number }>()
  let currentStocksValue = 0
  for (const asset of baseline.assets) {
    if (!asset.investable || asset.group !== 'stocks') continue
    const key = asset.symbol?.trim().toUpperCase() || asset.name.trim() || asset.assetId
    const entry = holdings.get(key) ?? { label: asset.name, value: 0 }
    entry.value += asset.value
    holdings.set(key, entry)
    currentStocksValue += asset.value
  }
  const totalInvestable = baseline.totals.investableAssetValue
  const targetStocksValue = totalInvestable * weightFor(allocation, 'stocks')
  const securities: SecurityAllocation[] = [...holdings.entries()].map(([key, entry]) => {
    const share = currentStocksValue > 0 ? entry.value / currentStocksValue : 0
    const targetValue = targetStocksValue * share
    const adjustmentValue = targetValue - entry.value
    return {
      key,
      label: entry.label,
      currentValue: entry.value,
      targetValue,
      adjustmentValue,
      action: actionOf(adjustmentValue, holdThreshold),
    }
  })
  return { currentStocksValue, targetStocksValue, securities }
}
