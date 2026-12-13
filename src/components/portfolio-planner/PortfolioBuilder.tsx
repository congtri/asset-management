import { useEffect, useMemo, useState } from 'react'
import {
  ASSET_GROUPS,
  type AssetGroup,
  type PortfolioBaseline,
  type PortfolioScenario,
} from '../../domain/types'
import {
  concentrationMetrics,
  expectedAnnualReturn,
  optimizeMinimumVariance,
  portfolioVolatility,
  totalWeight,
  validateAllocation,
  weightFor,
  type OptimizationMessage,
} from '../../domain/portfolioAllocation'
import { requiredReturn } from '../../domain/portfolioPlanning'
import { formatMoney, formatPercent } from '../../domain/money'
import { useI18n } from '../../i18n'
import { Badge, Button, Card, InlineNotice, Segmented } from '../ui'
import {
  allocationIssueMessage,
  groupLabel,
  optimizationMessage,
  requiredReasonMessage,
} from './helpers'
import { PercentInput } from './inputs'

export function PortfolioBuilder({
  baseline,
  scenario,
  investableGroups,
  busy,
  onSave,
}: {
  baseline: PortfolioBaseline
  scenario: PortfolioScenario
  investableGroups: Set<AssetGroup>
  busy?: boolean
  onSave: (next: PortfolioScenario) => void
}) {
  const { t, locale } = useI18n()
  const pct = (label: string) => `${label} (%)`
  const [allocation, setAllocation] = useState(scenario.allocation)
  const [mode, setMode] = useState(scenario.mode)

  useEffect(() => {
    setAllocation(scenario.allocation)
    setMode(scenario.mode)
  }, [scenario.id, scenario.updatedAt])

  const currentByGroup = useMemo(() => {
    const values = Object.fromEntries(
      ASSET_GROUPS.map((group) => [group, 0]),
    ) as Record<AssetGroup, number>
    for (const asset of baseline.assets) {
      if (asset.investable) values[asset.group] += asset.value
    }
    return values
  }, [baseline])

  const totalInvestable = baseline.totals.investableAssetValue
  const validation = validateAllocation(
    allocation,
    scenario.assumptions.assetGroups,
    scenario.riskProfile,
    { investableGroups },
  )
  const expected = expectedAnnualReturn(allocation, scenario.assumptions.assetGroups)
  const volatility = portfolioVolatility(
    allocation,
    scenario.assumptions.assetGroups,
    scenario.assumptions.correlations,
  )
  const concentration = concentrationMetrics(allocation)
  const required = requiredReturn(baseline, scenario.objective)
  const total = totalWeight(allocation)

  const setWeight = (group: AssetGroup, weight: number | null) => {
    setAllocation((current) => {
      const next = { ...current }
      const value = weight ?? 0
      if (value <= 0) delete next[group]
      else next[group] = value
      return next
    })
  }

  const save = (next: Partial<PortfolioScenario>) => {
    onSave({
      ...scenario,
      ...next,
      mode,
      allocation,
      status: 'draft',
      result: undefined,
    })
  }

  const generate = () => {
    const result = optimizeMinimumVariance({
      assumptions: scenario.assumptions.assetGroups,
      correlations: scenario.assumptions.correlations,
      riskProfile: scenario.riskProfile,
      requiredMonthlyReturn: required.requiredMonthlyReturn,
      investableGroups,
    })
    if (result.status === 'feasible' && result.weights) {
      setAllocation(result.weights)
      setMode('automatic')
      onSave({
        ...scenario,
        mode: 'automatic',
        allocation: result.weights,
        optimization: {
          status: 'feasible',
          objective: 'minimum_variance',
          iterations: result.iterations,
        },
        status: 'draft',
        result: undefined,
      })
      return
    }
    onSave({
      ...scenario,
      mode: 'automatic',
      optimization: {
        status: result.status === 'error' ? 'error' : 'infeasible',
        objective: 'minimum_variance',
        message: result.message,
      },
      status: result.status === 'error' ? 'error' : 'infeasible',
    })
  }

  return (
    <div className="planner-stack">
      <Card
        title={t('Allocation')}
        subtitle={t('Target weights apply to investable asset value, not total net worth.')}
        actions={
          <Segmented
            ariaLabel={t('Allocation mode')}
            value={mode}
            options={[
              { value: 'manual', label: t('Manual') },
              { value: 'automatic', label: t('Automatic') },
            ]}
            onChange={(value) => {
              setMode(value)
              onSave({ ...scenario, mode: value, status: 'draft', result: undefined })
            }}
          />
        }
      >
        <div className="table-wrap">
          <table className="data-table planner-table">
            <thead>
              <tr>
                <th>{t('Group')}</th>
                <th className="right">{t('Current value')}</th>
                <th className="right">{t('Current weight')}</th>
                <th>{pct(t('Target weight'))}</th>
                <th className="right">{t('Target value')}</th>
              </tr>
            </thead>
            <tbody>
              {ASSET_GROUPS.map((group) => {
                const assumption = scenario.assumptions.assetGroups.find(
                  (entry) => entry.group === group,
                )
                const enabled = Boolean(assumption?.enabled)
                const currentValue = currentByGroup[group]
                const targetWeight = weightFor(allocation, group)
                return (
                  <tr key={group} className={enabled ? undefined : 'is-muted'}>
                    <td className="planner-group-cell">
                      <strong>{groupLabel(t, group)}</strong>
                      {enabled ? null : <span className="muted small"> · {t('Disabled')}</span>}
                    </td>
                    <td className="right num">{formatMoney(currentValue, locale)}</td>
                    <td className="right num">
                      {totalInvestable > 0
                        ? formatPercent(currentValue / totalInvestable, locale)
                        : '—'}
                    </td>
                    <td>
                      <PercentInput
                        value={targetWeight}
                        ariaLabel={t('Target weight for {group}', {
                          group: groupLabel(t, group),
                        })}
                        onChange={(value) => setWeight(group, value)}
                      />
                    </td>
                    <td className="right num">
                      {formatMoney(totalInvestable * targetWeight, locale)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <th>{t('Total')}</th>
                <th className="right num">{formatMoney(totalInvestable, locale)}</th>
                <th className="right num">{totalInvestable > 0 ? '100%' : '—'}</th>
                <th className="num">
                  <strong>{formatPercent(total, locale)}</strong>
                </th>
                <th className="right num">{formatMoney(totalInvestable * total, locale)}</th>
              </tr>
            </tfoot>
          </table>
        </div>

        {validation.issues.length > 0 ? (
          <InlineNotice tone="danger">
            <ul className="planner-issue-list">
              {validation.issues.map((issue, index) => (
                <li key={`${issue.code}-${issue.group ?? index}`}>
                  {allocationIssueMessage(t, issue)}
                  {issue.group ? ` · ${groupLabel(t, issue.group)}` : ''}
                </li>
              ))}
            </ul>
          </InlineNotice>
        ) : (
          <InlineNotice tone="success">{t('Allocation satisfies the configured constraints.')}</InlineNotice>
        )}

        <div className="planner-card-actions">
          <Button icon="check" loading={busy} onClick={() => save({})}>
            {t('Save scenario')}
          </Button>
          {mode === 'automatic' ? (
            <Button
              variant="soft"
              onClick={() => {
                setMode('manual')
                onSave({
                  ...scenario,
                  mode: 'manual',
                  optimization: undefined,
                  status: 'draft',
                  result: undefined,
                })
              }}
            >
              {t('Copy to manual and edit')}
            </Button>
          ) : null}
        </div>
      </Card>

      <div className="planner-metric-grid">
        <Card title={pct(t('Expected annual return'))}>
          <strong className="tool-metric-value num">
            {expected === null ? '—' : formatPercent(expected, locale)}
          </strong>
          <p className="muted small">{t('Arithmetic weighted average of the group assumptions.')}</p>
        </Card>
        <Card title={pct(t('Portfolio volatility'))}>
          <strong className="tool-metric-value num">
            {volatility === null ? '—' : formatPercent(volatility, locale)}
          </strong>
          <p className="muted small">
            {volatility === null
              ? t('Volatility needs a complete correlation matrix.')
              : t('Annualized standard deviation from the covariance matrix.')}
          </p>
          {volatility !== null &&
          volatility > scenario.riskProfile.targetAnnualVolatility ? (
            <p className="field-error">{t('Volatility is above the target.')}</p>
          ) : null}
        </Card>
        <Card title={pct(t('Required annual return'))}>
          <strong className="tool-metric-value num">
            {required.requiredAnnualReturn === null
              ? '—'
              : formatPercent(required.requiredAnnualReturn, locale)}
          </strong>
          <p className="muted small">{requiredReasonMessage(t, required.reason)}</p>
        </Card>
        <Card title={t('Concentration (HHI)')}>
          <strong className="tool-metric-value num">{concentration.hhi.toFixed(3)}</strong>
          <p className="muted small">
            {concentration.largestGroup
              ? t('Largest group: {group} at {weight}.', {
                  group: groupLabel(t, concentration.largestGroup),
                  weight: formatPercent(concentration.largestWeight, locale),
                })
              : t('No target weight assigned yet.')}
          </p>
        </Card>
      </div>

      <Card
        title={t('Automatic allocation')}
        subtitle={t(
          'Minimizes portfolio variance subject to weights, return and liquidity constraints.',
        )}
      >
        <div className="planner-card-actions">
          <Button onClick={generate} loading={busy}>
            {t('Generate allocation')}
          </Button>
          {scenario.optimization ? (
            <Badge
              tone={
                scenario.optimization.status === 'feasible'
                  ? 'accent'
                  : scenario.optimization.status === 'infeasible'
                    ? 'gold'
                    : 'danger'
              }
            >
              {scenario.optimization.status === 'feasible'
                ? t('Feasible')
                : scenario.optimization.status === 'infeasible'
                  ? t('Infeasible')
                  : t('Error')}
            </Badge>
          ) : null}
        </div>
        {scenario.optimization?.message ? (
          <InlineNotice
            tone={
              scenario.optimization.status === 'feasible'
                ? 'success'
                : scenario.optimization.status === 'infeasible'
                  ? 'warning'
                  : 'danger'
            }
          >
            {optimizationMessage(t, scenario.optimization.message as OptimizationMessage)}
          </InlineNotice>
        ) : (
          <p className="muted small">
            {t(
              'The optimizer needs a return and volatility for every enabled group, plus correlations.',
            )}
          </p>
        )}
        <p className="muted small">
          {t(
            'If the optimizer cannot meet the goal, adjust the horizon, contributions, target or constraints. The app never changes them for you.',
          )}
        </p>
      </Card>
    </div>
  )
}
