import { useMemo, useState } from 'react'
import {
  ASSET_GROUPS,
  type AssetGroup,
  type MarketScenario,
  type PortfolioBaseline,
  type PortfolioPlan,
  type PortfolioScenario,
} from '../../domain/types'
import { formatMoney, formatPercent } from '../../domain/money'
import { formatDate } from '../../domain/periods'
import { requiredReturn } from '../../domain/portfolioPlanning'
import { calculateScenarioResult } from '../../domain/portfolioSimulation'
import {
  liquidityAnalysis,
  stressTestBaseline,
} from '../../domain/portfolioPlanningRisk'
import {
  concentrationMetrics,
  expectedAnnualReturn,
} from '../../domain/portfolioAllocation'
import { useI18n } from '../../i18n'
import { Badge, Card, InlineNotice } from '../ui'
import {
  goalStatusLabel,
  groupLabel,
  marketLabel,
  requiredReasonMessage,
} from './helpers'
import { PercentInput } from './inputs'
import { ProjectionChart } from './ProjectionChart'

const MARKETS: MarketScenario[] = ['bull', 'base', 'bear']

export function SimulationDashboard({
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
  const [shocks, setShocks] = useState<Partial<Record<AssetGroup, number>>>({})

  const calculation = useMemo(
    () =>
      calculateScenarioResult({
        baseline,
        objective: scenario.objective,
        riskProfile: scenario.riskProfile,
        advanced: scenario.advanced,
        assumptions: {
          assetGroups: scenario.assumptions.assetGroups,
          correlations: scenario.assumptions.correlations,
          marketReturns: scenario.assumptions.marketReturns,
        },
        allocation: scenario.allocation,
      }),
    [baseline, scenario],
  )

  const required = requiredReturn(baseline, scenario.objective)
  const expected = expectedAnnualReturn(
    scenario.allocation,
    scenario.assumptions.assetGroups,
  )
  const concentration = concentrationMetrics(scenario.allocation)
  const liquidity = liquidityAnalysis(baseline)
  const stress = stressTestBaseline(baseline, shocks)
  const result = calculation.result
  const baseProjection = result.projectedNavAtTargetDate.base
  const baseGap = result.goalGapAtTargetDate.base

  return (
    <div className="planner-stack">
      <div className="planner-metric-grid">
        <Card title={t('Projected net worth at target date')}>
          <strong className="tool-metric-value num">
            {formatMoney(baseProjection, locale)}
          </strong>
          <p className="muted small">
            {t('Base path, assuming the target allocation is maintained.')}
          </p>
        </Card>
        <Card title={t('Goal gap')}>
          <strong
            className={`tool-metric-value num ${baseGap < 0 ? 'gain-down' : 'gain-up'}`}
          >
            {formatMoney(baseGap, locale, { signed: true })}
          </strong>
          <p className="muted small">{t('Projected net worth minus target net worth.')}</p>
        </Card>
        <Card title={t('Goal status')}>
          <Badge
            tone={
              result.goalStatus.base === 'achieved'
                ? 'accent'
                : result.goalStatus.base === 'not_achieved'
                  ? 'gold'
                  : 'neutral'
            }
          >
            {goalStatusLabel(t, result.goalStatus.base)}
          </Badge>
          <p className="muted small">
            {t('Bull: {bull}. Bear: {bear}.', {
              bull: goalStatusLabel(t, result.goalStatus.bull),
              bear: goalStatusLabel(t, result.goalStatus.bear),
            })}
          </p>
        </Card>
        <Card title={t('Total external contributions')}>
          <strong className="tool-metric-value num">
            {formatMoney(result.totalExternalContributions, locale)}
          </strong>
          <p className="muted small">
            {t('Internal transfers between your own assets are not contributions.')}
          </p>
        </Card>
      </div>

      <Card
        title={t('Bull, Base and Bear projection')}
        subtitle={t(
          'Deterministic monthly compounding. This is an illustration, not a forecast or a guarantee.',
        )}
      >
        <ProjectionChart
          targetNav={required.nominalTargetNav}
          series={MARKETS.map((market) => ({
            market,
            points: calculation.simulations[market].points,
          }))}
        />
        <div className="table-wrap">
          <table className="data-table planner-table">
            <thead>
              <tr>
                <th>{t('Path')}</th>
                <th className="right">{t('Projected NAV')}</th>
                <th className="right">{t('Gap to target')}</th>
                <th>{t('Status')}</th>
              </tr>
            </thead>
            <tbody>
              {MARKETS.map((market) => (
                <tr key={market}>
                  <td>
                    <strong>{marketLabel(t, market)}</strong>
                    {calculation.simulations[market].missingGroups.length > 0 ? (
                      <span className="muted small">
                        {' '}
                        · {t('Missing market returns')}
                      </span>
                    ) : null}
                  </td>
                  <td className="right num">
                    {formatMoney(result.projectedNavAtTargetDate[market], locale)}
                  </td>
                  <td
                    className={`right num ${result.goalGapAtTargetDate[market] < 0 ? 'gain-down' : 'gain-up'}`}
                  >
                    {formatMoney(result.goalGapAtTargetDate[market], locale, { signed: true })}
                  </td>
                  <td>{goalStatusLabel(t, result.goalStatus[market])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="planner-metric-row">
          <div>
            <dt>{t('Target NAV')}</dt>
            <dd className="num">
              {required.nominalTargetNav === null
                ? '—'
                : formatMoney(required.nominalTargetNav, locale)}
            </dd>
          </div>
          <div>
            <dt>{t('Target date')}</dt>
            <dd className="num">{formatDate(plan.objective.targetDate, locale)}</dd>
          </div>
          <div>
            <dt>{pct(t('Required annual return'))}</dt>
            <dd className="num">
              {required.requiredAnnualReturn === null
                ? '—'
                : formatPercent(required.requiredAnnualReturn, locale)}
            </dd>
          </div>
          <div>
            <dt>{pct(t('Expected annual return'))}</dt>
            <dd className="num">{expected === null ? '—' : formatPercent(expected, locale)}</dd>
          </div>
          <div>
            <dt>{pct(t('Portfolio volatility'))}</dt>
            <dd className="num">
              {result.annualVolatility === null
                ? '—'
                : formatPercent(result.annualVolatility, locale)}
            </dd>
          </div>
          <div>
            <dt>{t('Liabilities at target date')}</dt>
            <dd className="num">
              {formatMoney(calculation.simulations.base.endingLiabilities, locale)}
            </dd>
          </div>
          <div>
            <dt>{t('Non-investable value at target date')}</dt>
            <dd className="num">
              {formatMoney(calculation.simulations.base.endingNonInvestableValue, locale)}
            </dd>
          </div>
          <div>
            <dt>{t('Total interest paid')}</dt>
            <dd className="num">
              {formatMoney(calculation.simulations.base.totalInterestPaid, locale)}
            </dd>
          </div>
          <div>
            <dt>{t('Investment gain (Base)')}</dt>
            <dd className="num">
              {formatMoney(
                calculation.simulations.base.finalInvestableValue -
                  baseline.totals.investableAssetValue -
                  result.totalExternalContributions,
                locale,
                { signed: true },
              )}
            </dd>
          </div>
        </dl>
        <InlineNotice
          tone={required.reason === 'ok' ? 'info' : 'warning'}
        >
          {requiredReasonMessage(t, required.reason)}
        </InlineNotice>
        <InlineNotice tone="info">
          {t(
            'Non-investable assets and liabilities are held constant during the projection. Contributions are applied at the configured timing and the target allocation is assumed to be rebalanced periodically.',
          )}
        </InlineNotice>
        <InlineNotice tone="info">
          {t(
            'Maximum drawdown and probability of reaching the goal are not available. Deterministic projections cannot provide them.',
          )}
        </InlineNotice>
      </Card>

      <div className="planner-metric-grid">
        <Card title={t('Asset-group concentration')}>
          <strong className="tool-metric-value num">{concentration.hhi.toFixed(3)}</strong>
          <p className="muted small">
            {t('{count} groups have a non-zero target weight.', {
              count: concentration.groupsWithWeight,
            })}
          </p>
          {concentration.largestGroup ? (
            <p className="muted small">
              {t('Largest weight: {group} at {weight}.', {
                group: groupLabel(t, concentration.largestGroup),
                weight: formatPercent(concentration.largestWeight, locale),
              })}
            </p>
          ) : null}
        </Card>
        <Card title={t('Liquidity')}>
          <dl className="planner-mini-facts">
            <div>
              <dt>{t('Investable share of assets')}</dt>
              <dd className="num">
                {liquidity.investableShareOfAssets === null
                  ? '—'
                  : formatPercent(liquidity.investableShareOfAssets, locale)}
              </dd>
            </div>
            <div>
              <dt>{t('Liquid share of investable assets')}</dt>
              <dd className="num">
                {liquidity.liquidShareOfInvestable === null
                  ? '—'
                  : formatPercent(liquidity.liquidShareOfInvestable, locale)}
              </dd>
            </div>
            <div>
              <dt>{t('Non-investable share of assets')}</dt>
              <dd className="num">
                {liquidity.nonInvestableShareOfAssets === null
                  ? '—'
                  : formatPercent(liquidity.nonInvestableShareOfAssets, locale)}
              </dd>
            </div>
          </dl>
        </Card>
      </div>

      <Card
        title={t('Group stress test')}
        subtitle={t(
          'Hypothetical group shocks on baseline values. Liabilities stay unchanged. This is not a probabilistic loss estimate.',
        )}
      >
        <div className="table-wrap">
          <table className="data-table planner-table">
            <thead>
              <tr>
                <th>{t('Group')}</th>
                <th className="right">{t('Baseline value')}</th>
                <th>{pct(t('Shock'))}</th>
                <th className="right">{t('Stressed value')}</th>
                <th className="right">{t('Impact')}</th>
              </tr>
            </thead>
            <tbody>
              {ASSET_GROUPS.map((group) => {
                const entry = stress.groups.find((item) => item.group === group)
                return (
                  <tr key={group}>
                    <td>
                      <strong>{groupLabel(t, group)}</strong>
                    </td>
                    <td className="right num">
                      {formatMoney(entry?.baselineValue ?? 0, locale)}
                    </td>
                    <td>
                      <PercentInput
                        value={shocks[group] ?? 0}
                        ariaLabel={t('Stress shock for {group}', {
                          group: groupLabel(t, group),
                        })}
                        onChange={(value) =>
                          setShocks((current) => ({
                            ...current,
                            [group]: Math.max(-1, value ?? 0),
                          }))
                        }
                      />
                    </td>
                    <td className="right num">
                      {formatMoney(entry?.stressedValue ?? 0, locale)}
                    </td>
                    <td className="right num">
                      {formatMoney(entry?.impact ?? 0, locale, { signed: true })}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <dl className="planner-metric-row">
          <div>
            <dt>{t('Stressed net worth')}</dt>
            <dd className="num">{formatMoney(stress.stressedTotalNav, locale)}</dd>
          </div>
          <div>
            <dt>{t('Net worth impact')}</dt>
            <dd className={`num ${stress.impact < 0 ? 'gain-down' : 'gain-up'}`}>
              {formatMoney(stress.impact, locale, { signed: true })}
            </dd>
          </div>
        </dl>
      </Card>
    </div>
  )
}
