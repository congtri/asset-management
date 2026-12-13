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

  const actions: PortfolioAction[] = ASSET_GROUPS.map((group) => {
    const currentInvestableValue = current[group]
    const targetWeight = weightFor(input.allocation, group)
    const targetValue = totalInvestableValue * targetWeight
    const adjustmentValue = targetValue - currentInvestableValue
    return {
      group,
      currentInvestableValue,
      currentWeight:
        totalInvestableValue > 0 ? currentInvestableValue / totalInvestableValue : 0,
      targetValue,
      targetWeight,
      adjustmentValue,
      action: actionOf(adjustmentValue, threshold),
    }
  })

  const plan: RebalancePlan = {
    mode,
    totalInvestableValue,
    actions,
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
