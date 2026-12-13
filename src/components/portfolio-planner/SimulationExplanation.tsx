import { formatMoney, formatPercent } from '../../domain/money'
import { formatDate } from '../../domain/periods'
import {
  expectedAnnualReturn,
  portfolioVolatility,
  weightFor,
} from '../../domain/portfolioAllocation'
import {
  defaultAdvancedAssumptions,
  nominalTargetNav,
  planningHorizon,
  requiredReturn,
} from '../../domain/portfolioPlanning'
import {
  ASSET_GROUPS,
  type PortfolioBaseline,
  type PortfolioPlan,
  type PortfolioScenario,
} from '../../domain/types'
import { useI18n } from '../../i18n'
import { Card, InlineNotice } from '../ui'
import { groupLabel } from './helpers'

export function SimulationExplanation({
  plan,
  baseline,
  scenario,
}: {
  plan: PortfolioPlan
  baseline: PortfolioBaseline
  scenario: PortfolioScenario
}) {
  const { t, locale } = useI18n()
  const pct = (label: string) => `${label} (%)`
  const horizon = planningHorizon(baseline.capturedAt, scenario.objective.targetDate)
  const nominalTarget = horizon
    ? nominalTargetNav(scenario.objective, horizon)
    : null
  const required = requiredReturn(baseline, scenario.objective)
  const expected = expectedAnnualReturn(
    scenario.allocation,
    scenario.assumptions.assetGroups,
  )
  const volatility = portfolioVolatility(
    scenario.allocation,
    scenario.assumptions.assetGroups,
    scenario.assumptions.correlations,
  )
  const advanced = scenario.advanced ?? defaultAdvancedAssumptions()
  const growth = ASSET_GROUPS.filter(
    (group) => Math.abs(advanced.nonInvestableGrowth[group] ?? 0) > 1e-9,
  )

  return (
    <Card
      title={t('Plan explanation')}
      subtitle={t('Everything this simulation assumes, in one place.')}
    >
      <div className="planner-explanation-grid">
        <section className="planner-explanation-section">
          <h3>{t('Plan and goal')}</h3>
          <dl className="planner-facts">
            <div>
              <dt>{t('Target NAV')}</dt>
              <dd className="num">{formatMoney(scenario.objective.targetNav, locale)}</dd>
            </div>
            <div>
              <dt>{t('Nominal target at target date')}</dt>
              <dd className="num">{nominalTarget === null ? '—' : formatMoney(nominalTarget, locale)}</dd>
            </div>
            <div>
              <dt>{t('Target date')}</dt>
              <dd>{formatDate(scenario.objective.targetDate, locale)}</dd>
            </div>
            <div>
              <dt>{t('Horizon')}</dt>
              <dd>
                {horizon
                  ? t('{months} months', { months: horizon.months })
                  : t('Not configured')}
              </dd>
            </div>
            <div>
              <dt>{pct(t('Inflation rate'))}</dt>
              <dd className="num">{formatPercent(scenario.objective.inflationRate, locale)}</dd>
            </div>
            <div>
              <dt>{t('Monthly contribution')}</dt>
              <dd className="num">{formatMoney(scenario.objective.monthlyContribution, locale)}</dd>
            </div>
            <div>
              <dt>{t('Contribution timing')}</dt>
              <dd>
                {t(
                  scenario.objective.contributionTiming === 'beginning_of_month'
                    ? 'Beginning of month'
                    : 'End of month',
                )}
              </dd>
            </div>
            <div>
              <dt>{pct(t('Required annual return'))}</dt>
              <dd className="num">
                {required.requiredAnnualReturn === null
                  ? '—'
                  : formatPercent(required.requiredAnnualReturn, locale)}
              </dd>
            </div>
          </dl>
        </section>

        <section className="planner-explanation-section">
          <h3>{t('Baseline')}</h3>
          <dl className="planner-facts">
            <div>
              <dt>{t('Current net worth')}</dt>
              <dd className="num">{formatMoney(baseline.totals.totalNav, locale)}</dd>
            </div>
            <div>
              <dt>{t('Investable asset value')}</dt>
              <dd className="num">{formatMoney(baseline.totals.investableAssetValue, locale)}</dd>
            </div>
            <div>
              <dt>{t('Non-investable asset value')}</dt>
              <dd className="num">
                {formatMoney(baseline.totals.nonInvestableAssetValue, locale)}
              </dd>
            </div>
            <div>
              <dt>{t('Total liabilities')}</dt>
              <dd className="num">{formatMoney(baseline.totals.totalLiabilities, locale)}</dd>
            </div>
            <div>
              <dt>{t('Baseline date')}</dt>
              <dd>{formatDate(baseline.capturedAt.slice(0, 10), locale)}</dd>
            </div>
            <div>
              <dt>{t('Saved plan')}</dt>
              <dd>{plan.name}</dd>
            </div>
          </dl>
        </section>

        <section className="planner-explanation-section">
          <h3>{pct(t('Target allocation'))}</h3>
          {ASSET_GROUPS.every((group) => weightFor(scenario.allocation, group) <= 0) ? (
            <p className="muted small">{t('No target allocation saved yet.')}</p>
          ) : (
            <ul className="planner-allocation-list">
              {ASSET_GROUPS.filter(
                (group) => weightFor(scenario.allocation, group) > 0,
              ).map((group) => (
                <li key={group}>
                  <span>{groupLabel(t, group)}</span>
                  <b className="num">{formatPercent(weightFor(scenario.allocation, group), locale)}</b>
                </li>
              ))}
            </ul>
          )}
          <dl className="planner-facts planner-explanation-facts">
            <div>
              <dt>{pct(t('Expected annual return'))}</dt>
              <dd className="num">{expected === null ? '—' : formatPercent(expected, locale)}</dd>
            </div>
            <div>
              <dt>{pct(t('Portfolio volatility'))}</dt>
              <dd className="num">
                {volatility === null ? '—' : formatPercent(volatility, locale)}
              </dd>
            </div>
            <div>
              <dt>{t('Correlations configured')}</dt>
              <dd className="num">{scenario.assumptions.correlations.length}</dd>
            </div>
          </dl>
        </section>

        <section className="planner-explanation-section">
          <h3>{t('Advanced assumptions')}</h3>
          <dl className="planner-facts">
            <div>
              <dt>{t('Non-investable growth')}</dt>
              <dd>
                {growth.length === 0
                  ? t('Not configured')
                  : growth
                      .map(
                        (group) =>
                          `${groupLabel(t, group)} ${formatPercent(
                            advanced.nonInvestableGrowth[group] ?? 0,
                            locale,
                          )}`,
                      )
                      .join(' · ')}
              </dd>
            </div>
            <div>
              <dt>{pct(t('Liability annual interest rate'))}</dt>
              <dd className="num">
                {formatPercent(advanced.liability.annualInterestRate, locale)}
              </dd>
            </div>
            <div>
              <dt>{t('Liability monthly payment')}</dt>
              <dd className="num">{formatMoney(advanced.liability.monthlyPayment, locale)}</dd>
            </div>
            <div>
              <dt>{pct(t('Sell tax rate'))}</dt>
              <dd className="num">{formatPercent(advanced.sellTaxRate, locale)}</dd>
            </div>
          </dl>
        </section>
      </div>

      <div className="planner-explanation-notes">
        <h3>{t('How the simulation works')}</h3>
        <ul>
          <li>
            {t(
              'Returns are compounded monthly and external contributions are applied at the configured timing.',
            )}
          </li>
          <li>
            {t(
              'The target allocation is assumed to be rebalanced periodically through the projection.',
            )}
          </li>
          <li>
            {t(
              'Non-investable assets and liabilities follow the advanced assumptions. Without them they stay unchanged.',
            )}
          </li>
          <li>
            {t(
              'Contributions are new external capital. Internal transfers between your own assets are not counted.',
            )}
          </li>
          <li>{t('Fees and taxes are not modelled in the deterministic projection.')}</li>
        </ul>
      </div>

      <InlineNotice tone="info">
        {t(
          'A deterministic projection is an illustration, not a forecast or a guarantee. Monte Carlo probability and path drawdowns are available in the Advanced tab of the plan.',
        )}
      </InlineNotice>
    </Card>
  )
}
