import { GROUP_META, type AssetGroup, type LiquidityLevel, type MarketScenario, type GoalStatus, type PortfolioActionKind } from '../../domain/types'
import type { AllocationIssue } from '../../domain/portfolioAllocation'
import type { OptimizationMessage } from '../../domain/portfolioAllocation'
import type { RequiredReturnReason } from '../../domain/portfolioPlanning'
import type { Translate } from '../../i18n'

export function groupLabel(t: Translate, group: AssetGroup): string {
  return t(GROUP_META[group].label)
}

export function liquidityLabel(t: Translate, liquidity: LiquidityLevel): string {
  switch (liquidity) {
    case 'high':
      return t('High liquidity')
    case 'medium':
      return t('Medium liquidity')
    case 'low':
      return t('Low liquidity')
  }
}

export function marketLabel(t: Translate, market: MarketScenario): string {
  switch (market) {
    case 'bull':
      return t('Bull')
    case 'base':
      return t('Base')
    case 'bear':
      return t('Bear')
  }
}

export function goalStatusLabel(t: Translate, status: GoalStatus): string {
  switch (status) {
    case 'achieved':
      return t('Achieved')
    case 'not_achieved':
      return t('Not achieved')
    case 'incomplete':
      return t('Incomplete')
  }
}

export function actionLabel(t: Translate, action: PortfolioActionKind): string {
  switch (action) {
    case 'buy':
      return t('Buy')
    case 'sell':
      return t('Sell')
    case 'hold':
      return t('Hold')
  }
}

export function optimizationMessage(t: Translate, message: OptimizationMessage): string {
  switch (message) {
    case 'ok':
      return t('Allocation generated.')
    case 'no-investable-holdings':
      return t('The baseline has no investable holdings yet. Classify a holding as investable first.')
    case 'no-enabled-groups':
      return t('Enable at least one asset group with valid assumptions.')
    case 'missing-return-assumptions':
      return t('Add an expected return for every enabled group.')
    case 'missing-volatility-assumptions':
      return t('Add an annual volatility for every enabled group.')
    case 'missing-correlations':
      return t('Add the missing correlations before running the optimizer.')
    case 'matrix-not-positive-semidefinite':
      return t('The correlation matrix is not positive semi-definite.')
    case 'infeasible-bounds':
      return t('The minimum and maximum weights cannot sum to 100%.')
    case 'infeasible-return-target':
      return t('The required return is higher than the best possible allocation allows.')
    case 'infeasible-constraints':
      return t('No allocation satisfies every constraint.')
    case 'solver-failed':
      return t('The solver could not find a feasible allocation.')
  }
}

export function allocationIssueMessage(t: Translate, issue: AllocationIssue): string {
  switch (issue.code) {
    case 'weight-out-of-range':
      return t('Weights must be between 0% and 100%.')
    case 'weight-disabled-group':
      return t('This asset group is disabled for this plan.')
    case 'weight-without-investable-holding':
      return t('This asset group has no investable holdings in the baseline.')
    case 'sum-not-one':
      return t('Target weights must add up to 100%.')
    case 'below-minimum':
      return t('A weight is below its configured minimum.')
    case 'above-maximum':
      return t('A weight is above its configured maximum.')
    case 'minimum-liquid':
      return t('Liquid allocation is below the minimum.')
    case 'maximum-illiquid':
      return t('Illiquid allocation is above the maximum.')
  }
}

export function requiredReasonMessage(t: Translate, reason: RequiredReturnReason): string {
  switch (reason) {
    case 'ok':
      return t('Required return is available.')
    case 'horizon-invalid':
      return t('Set a target date after the baseline date.')
    case 'target-invalid':
      return t('Enter a target net worth greater than zero.')
    case 'no-investable-assets':
      return t('No investable assets or external contributions, so a required return cannot be calculated.')
    case 'target-covered':
      return t('Non-investable assets already cover the target after liabilities.')
    case 'target-reachable-without-return':
      return t('Contributions alone can reach the target, so no positive return is required.')
    case 'target-unreachable':
      return t('Even the highest tested return does not reach the target.')
  }
}
