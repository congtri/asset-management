import { useState } from 'react'
import type { PortfolioBaseline, PortfolioScenario } from '../../domain/types'
import { formatMoney, formatPercent } from '../../domain/money'
import {
  buildRebalancePlan,
  type RebalanceMode,
} from '../../domain/portfolioRebalancing'
import { useI18n } from '../../i18n'
import { Badge, Card, Field, InlineNotice, Segmented } from '../ui'
import { actionLabel, groupLabel } from './helpers'

export function ActionPlanPanel({
  baseline,
  scenario,
}: {
  baseline: PortfolioBaseline
  scenario: PortfolioScenario
}) {
  const { t, locale } = useI18n()
  const pct = (label: string) => `${label} (%)`
  const [mode, setMode] = useState<RebalanceMode>('immediate')
  const [months, setMonths] = useState(12)

  const plan = buildRebalancePlan({
    baseline,
    allocation: scenario.allocation,
    mode,
    months,
    monthlyContribution: scenario.objective.monthlyContribution,
    taxRate: scenario.advanced?.sellTaxRate ?? 0,
  })

  return (
    <div className="planner-stack">
      <Card
        title={t('Rebalancing mode')}
        subtitle={t(
          'Actions are informational estimates. The app never places trades or changes your holdings.',
        )}
      >
        <div className="planner-control-stack">
          <Segmented
            ariaLabel={t('Rebalancing mode')}
            fullWidth
            value={mode}
            options={[
              { value: 'immediate', label: t('Immediate') },
              { value: 'gradual', label: t('Gradual') },
              { value: 'contribution', label: t('From contributions') },
            ]}
            onChange={setMode}
          />
          {mode === 'gradual' ? (
            <Field label={t('Spread over months')} htmlFor="planner-gradual-months">
              <input
                id="planner-gradual-months"
                className="input num"
                type="number"
                min={1}
                max={120}
                value={months}
                onChange={(event) =>
                  setMonths(Math.max(1, Math.min(120, Number(event.target.value) || 1)))
                }
              />
            </Field>
          ) : null}
          <InlineNotice tone="info">
            {t(
              'Internal transfers are not external contributions. Actual execution prices, fees and taxes may differ, and no fees are modelled.',
            )}
          </InlineNotice>
        </div>
      </Card>

      <Card title={t('Target versus current')} padded={false}>
        <div className="table-wrap">
          <table className="data-table planner-table">
            <thead>
              <tr>
                <th>{t('Group')}</th>
                <th className="right">{t('Current value')}</th>
                <th className="right">{pct(t('Current weight'))}</th>
                <th className="right">{t('Target value')}</th>
                <th className="right">{pct(t('Target weight'))}</th>
                <th className="right">{t('Adjustment')}</th>
                <th className="right">{t('Estimated tax')}</th>
                <th>{t('Action')}</th>
              </tr>
            </thead>
            <tbody>
              {plan.actions.map((action) => (
                <tr key={action.group}>
                  <td>
                    <strong>{groupLabel(t, action.group)}</strong>
                  </td>
                  <td className="right num">
                    {formatMoney(action.currentInvestableValue, locale)}
                  </td>
                  <td className="right num">{formatPercent(action.currentWeight, locale)}</td>
                  <td className="right num">{formatMoney(action.targetValue, locale)}</td>
                  <td className="right num">{formatPercent(action.targetWeight, locale)}</td>
                  <td
                    className={`right num ${action.adjustmentValue < 0 ? 'gain-down' : action.adjustmentValue > 0 ? 'gain-up' : ''}`}
                  >
                    {formatMoney(action.adjustmentValue, locale, { signed: true })}
                  </td>
                  <td className="right num">
                    {formatMoney(action.estimatedTax ?? 0, locale)}
                  </td>
                  <td>
                    <Badge
                      tone={
                        action.action === 'buy'
                          ? 'accent'
                          : action.action === 'sell'
                            ? 'danger'
                            : 'neutral'
                      }
                    >
                      {actionLabel(t, action.action)}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {(plan.totalEstimatedTax ?? 0) > 0 ? (
        <InlineNotice tone="warning">
          {t('Estimated sell tax: {amount}. Net proceeds are lower than the gross adjustment.', {
            amount: formatMoney(plan.totalEstimatedTax ?? 0, locale),
          })}
        </InlineNotice>
      ) : null}

      {mode === 'gradual' && plan.perPeriodActions ? (
        <Card
          title={t('Monthly adjustments over {months} months', { months: plan.months ?? months })}
          padded={false}
        >
          <div className="table-wrap">
            <table className="data-table planner-table">
              <thead>
                <tr>
                  <th>{t('Group')}</th>
                  <th className="right">{t('Adjustment per month')}</th>
                  <th>{t('Action')}</th>
                </tr>
              </thead>
              <tbody>
                {plan.perPeriodActions.map((action) => (
                  <tr key={action.group}>
                    <td>
                      <strong>{groupLabel(t, action.group)}</strong>
                    </td>
                    <td
                      className={`right num ${action.adjustmentValue < 0 ? 'gain-down' : action.adjustmentValue > 0 ? 'gain-up' : ''}`}
                    >
                      {formatMoney(action.adjustmentValue, locale, { signed: true })}
                    </td>
                    <td>{actionLabel(t, action.action)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {mode === 'contribution' ? (
        <Card
          title={t('Contribution-based rebalancing')}
          subtitle={t(
            'New external contributions go to underweight groups first, before any selling.',
          )}
        >
          <dl className="planner-metric-row">
            <div>
              <dt>{t('Monthly contribution')}</dt>
              <dd className="num">
                {formatMoney(plan.monthlyContribution ?? 0, locale)}
              </dd>
            </div>
            <div>
              <dt>{t('Unallocated contribution')}</dt>
              <dd className="num">
                {formatMoney(plan.unallocatedContribution ?? 0, locale)}
              </dd>
            </div>
          </dl>
          {plan.contributionActions && plan.contributionActions.length > 0 ? (
            <div className="table-wrap">
              <table className="data-table planner-table">
                <thead>
                  <tr>
                    <th>{t('Group')}</th>
                    <th className="right">{t('Gap to target')}</th>
                    <th className="right">{t('Contribution this month')}</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.contributionActions.map((entry) => (
                    <tr key={entry.group}>
                      <td>
                        <strong>{groupLabel(t, entry.group)}</strong>
                      </td>
                      <td className="right num">{formatMoney(entry.gap, locale)}</td>
                      <td className="right num">{formatMoney(entry.amount, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted small">
              {t('There are no underweight groups at the current target allocation.')}
            </p>
          )}
        </Card>
      ) : null}
    </div>
  )
}
