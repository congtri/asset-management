import { useEffect, useMemo, useState } from 'react'
import {
  ASSET_GROUPS,
  type AdvancedPlanningAssumptions,
  type HistoricalReturnRow,
  type PortfolioBaseline,
  type PortfolioScenario,
} from '../../domain/types'
import { formatMoney, formatPercent } from '../../domain/money'
import { riskContributions, weightFor } from '../../domain/portfolioAllocation'
import { backtestAllocation } from '../../domain/portfolioBacktest'
import { runMonteCarlo } from '../../domain/portfolioMonteCarlo'
import { defaultAdvancedAssumptions } from '../../domain/portfolioPlanning'
import { stockLevelAllocation } from '../../domain/portfolioRebalancing'
import { useI18n, type Translate } from '../../i18n'
import { Badge, Button, Card, Field, InlineNotice } from '../ui'
import { actionLabel, groupLabel } from './helpers'
import { PercentInput } from './inputs'
import { MonteCarloChart } from './MonteCarloChart'

function monteCarloMessage(t: Translate, message: ReturnType<typeof runMonteCarlo>['message']) {
  switch (message) {
    case 'ok':
      return t('Simulation completed.')
    case 'horizon-invalid':
      return t('Set a target date after the baseline date.')
    case 'target-invalid':
      return t('Enter a target net worth greater than zero.')
    case 'allocation-incomplete':
      return t('Target weights must add up to 100% before simulation.')
    case 'missing-assumptions':
      return t('The simulation needs returns, volatility and correlations for every weighted group.')
    case 'matrix-not-positive-semidefinite':
      return t('The correlation matrix is not positive semi-definite.')
  }
}

export function AdvancedAnalytics({
  baseline,
  scenario,
  busy,
  onSave,
}: {
  baseline: PortfolioBaseline
  scenario: PortfolioScenario
  busy?: boolean
  onSave: (next: PortfolioScenario) => void
}) {
  const { t, locale } = useI18n()
  const pct = (label: string) => `${label} (%)`
  const base = scenario.advanced ?? defaultAdvancedAssumptions()
  const [trials, setTrials] = useState(base.monteCarlo.trials)
  const [seed, setSeed] = useState(base.monteCarlo.seed)
  const [historyRows, setHistoryRows] = useState<HistoricalReturnRow[]>(
    base.historicalReturns,
  )

  useEffect(() => {
    const current = scenario.advanced ?? defaultAdvancedAssumptions()
    setTrials(current.monteCarlo.trials)
    setSeed(current.monteCarlo.seed)
    setHistoryRows(current.historicalReturns)
  }, [scenario.id, scenario.updatedAt])

  const enabledGroups = scenario.assumptions.assetGroups
    .filter((entry) => entry.enabled)
    .map((entry) => entry.group)

  const monteCarlo = useMemo(
    () =>
      runMonteCarlo({
        baseline,
        objective: scenario.objective,
        allocation: scenario.allocation,
        assetGroups: scenario.assumptions.assetGroups,
        correlations: scenario.assumptions.correlations,
        advanced: scenario.advanced,
      }),
    [baseline, scenario],
  )

  const contributions = useMemo(
    () =>
      riskContributions(
        scenario.allocation,
        scenario.assumptions.assetGroups,
        scenario.assumptions.correlations,
      ),
    [scenario],
  )

  const stockPlan = useMemo(
    () => stockLevelAllocation(baseline, scenario.allocation),
    [baseline, scenario],
  )

  const backtest = useMemo(
    () =>
      backtestAllocation({
        allocation: scenario.allocation,
        assetGroups: scenario.assumptions.assetGroups,
        historicalReturns: historyRows,
        startingValue: baseline.totals.investableAssetValue,
      }),
    [baseline, scenario, historyRows],
  )

  const saveMonteCarlo = () => {
    const next: AdvancedPlanningAssumptions = {
      ...base,
      monteCarlo: { trials, seed, distribution: 'normal' },
    }
    onSave({ ...scenario, advanced: next, status: 'draft', result: undefined })
  }

  const saveHistory = () => {
    const next: AdvancedPlanningAssumptions = { ...base, historicalReturns: historyRows }
    onSave({ ...scenario, advanced: next, status: 'draft', result: undefined })
  }

  const updateRow = (index: number, patch: Partial<HistoricalReturnRow>) => {
    setHistoryRows((current) =>
      current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)),
    )
  }

  return (
    <div className="planner-stack">
      <Card
        title={t('Monte Carlo simulation')}
        subtitle={t(
          'Samples correlated monthly returns from the configured assumptions. Runs locally with a reproducible seed.',
        )}
        actions={
          <div className="planner-card-actions">
            <Field label={t('Trials')} htmlFor="planner-advanced-trials">
              <input
                id="planner-advanced-trials"
                className="input num"
                type="number"
                min={100}
                max={10000}
                step={100}
                value={trials}
                onChange={(event) =>
                  setTrials(Math.max(1, Math.min(20000, Number(event.target.value) || 1)))
                }
              />
            </Field>
            <Field label={t('Seed')} htmlFor="planner-advanced-seed">
              <input
                id="planner-advanced-seed"
                className="input num"
                type="number"
                value={seed}
                onChange={(event) => setSeed(Number(event.target.value) || 1)}
              />
            </Field>
            <Button size="sm" loading={busy} onClick={saveMonteCarlo}>
              {t('Run simulation')}
            </Button>
          </div>
        }
      >
        {monteCarlo.status !== 'ok' ? (
          <InlineNotice tone={monteCarlo.status === 'error' ? 'danger' : 'warning'}>
            {monteCarloMessage(t, monteCarlo.message)}
            {monteCarlo.missing.length > 0 ? (
              <span> · {monteCarlo.missing.map((key) => key.replace('|', ' / ')).join(', ')}</span>
            ) : null}
          </InlineNotice>
        ) : (
          <>
            <div className="planner-metric-grid">
              <Card title={t('Probability of reaching the goal')}>
                <strong className="tool-metric-value num">
                  {monteCarlo.probabilityOfGoal === null
                    ? '—'
                    : formatPercent(monteCarlo.probabilityOfGoal, locale)}
                </strong>
                <p className="muted small">
                  {t('{trials} simulated paths with seed {seed}.', {
                    trials: monteCarlo.trials,
                    seed: monteCarlo.seed,
                  })}
                </p>
              </Card>
              <Card title={t('Median projected net worth')}>
                <strong className="tool-metric-value num">
                  {monteCarlo.finalNav
                    ? formatMoney(monteCarlo.finalNav.p50, locale)
                    : '—'}
                </strong>
                <p className="muted small">
                  {monteCarlo.finalNav
                    ? t('5th–95th percentile: {low} – {high}.', {
                        low: formatMoney(monteCarlo.finalNav.p5, locale),
                        high: formatMoney(monteCarlo.finalNav.p95, locale),
                      })
                    : ''}
                </p>
              </Card>
              <Card title={t('Path maximum drawdown')}>
                <strong className="tool-metric-value num gain-down">
                  {monteCarlo.maxDrawdown
                    ? formatPercent(monteCarlo.maxDrawdown.average, locale)
                    : '—'}
                </strong>
                <p className="muted small">
                  {monteCarlo.maxDrawdown
                    ? t('Median {median}. Worst path {worst}.', {
                        median: formatPercent(monteCarlo.maxDrawdown.median, locale),
                        worst: formatPercent(monteCarlo.maxDrawdown.worst, locale),
                      })
                    : t('Not available.')}
                </p>
              </Card>
              <Card title={t('Percentile range at target date')}>
                <dl className="planner-mini-facts">
                  {monteCarlo.finalNav ? (
                    [
                      ['5%', monteCarlo.finalNav.p5],
                      ['25%', monteCarlo.finalNav.p25],
                      ['50%', monteCarlo.finalNav.p50],
                      ['75%', monteCarlo.finalNav.p75],
                      ['95%', monteCarlo.finalNav.p95],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd className="num">{formatMoney(value as number, locale)}</dd>
                      </div>
                    ))
                  ) : null}
                </dl>
              </Card>
            </div>
            <MonteCarloChart
              points={monteCarlo.points}
              targetNav={monteCarlo.nominalTargetNav}
            />
            <InlineNotice tone="info">
              {t(
                'Monte Carlo results are probabilistic illustrations, not forecasts or guarantees. They assume normal monthly returns and the configured correlations.',
              )}
            </InlineNotice>
          </>
        )}
      </Card>

      <Card
        title={t('Risk contribution')}
        subtitle={t('How much of portfolio volatility each group contributes.')}
      >
        {contributions === null ? (
          <InlineNotice tone="warning">
            {t('Risk contribution needs a complete covariance matrix.')}
          </InlineNotice>
        ) : (
          <div className="table-wrap">
            <table className="data-table planner-table">
              <thead>
                <tr>
                  <th>{t('Group')}</th>
                  <th className="right">{pct(t('Weight'))}</th>
                  <th className="right">{pct(t('Contribution to volatility'))}</th>
                  <th className="right">{pct(t('Share of risk'))}</th>
                </tr>
              </thead>
              <tbody>
                {contributions.map((entry) => (
                  <tr key={entry.group}>
                    <td>
                      <strong>{groupLabel(t, entry.group)}</strong>
                    </td>
                    <td className="right num">{formatPercent(entry.weight, locale)}</td>
                    <td className="right num">
                      {formatPercent(entry.contribution, locale)}
                    </td>
                    <td className="right num">{formatPercent(entry.share, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title={t('Stock-level allocation guidance')}
        subtitle={t(
          'Target stocks value is split by current holding proportions. Individual trade sizing is not provided.',
        )}
      >
        {stockPlan.securities.length === 0 ? (
          <InlineNotice tone="info">
            {t('The baseline has no investable stock holdings to split.')}
          </InlineNotice>
        ) : (
          <div className="table-wrap">
            <table className="data-table planner-table">
              <thead>
                <tr>
                  <th>{t('Holding')}</th>
                  <th className="right">{t('Current value')}</th>
                  <th className="right">{t('Target value')}</th>
                  <th className="right">{t('Adjustment')}</th>
                  <th>{t('Action')}</th>
                </tr>
              </thead>
              <tbody>
                {stockPlan.securities.map((entry) => (
                  <tr key={entry.key}>
                    <td>
                      <strong>{entry.label}</strong>
                    </td>
                    <td className="right num">{formatMoney(entry.currentValue, locale)}</td>
                    <td className="right num">{formatMoney(entry.targetValue, locale)}</td>
                    <td
                      className={`right num ${entry.adjustmentValue < 0 ? 'gain-down' : entry.adjustmentValue > 0 ? 'gain-up' : ''}`}
                    >
                      {formatMoney(entry.adjustmentValue, locale, { signed: true })}
                    </td>
                    <td>
                      <Badge
                        tone={
                          entry.action === 'buy'
                            ? 'accent'
                            : entry.action === 'sell'
                              ? 'danger'
                              : 'neutral'
                        }
                      >
                        {actionLabel(t, entry.action)}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <dl className="planner-metric-row">
          <div>
            <dt>{t('Current stocks value')}</dt>
            <dd className="num">{formatMoney(stockPlan.currentStocksValue, locale)}</dd>
          </div>
          <div>
            <dt>{t('Target stocks value')}</dt>
            <dd className="num">{formatMoney(stockPlan.targetStocksValue, locale)}</dd>
          </div>
        </dl>
      </Card>

      <Card
        title={t('Historical backtest')}
        subtitle={t(
          'Compound your own annual return rows with the target weights. The app does not invent historical data.',
        )}
        actions={
          <div className="planner-card-actions">
            <Button
              size="sm"
              variant="soft"
              onClick={() =>
                setHistoryRows((current) => [
                  ...current,
                  { label: `Year ${current.length + 1}`, returns: {} },
                ])
              }
            >
              {t('Add year')}
            </Button>
            <Button size="sm" loading={busy} onClick={saveHistory}>
              {t('Save backtest data')}
            </Button>
          </div>
        }
      >
        {historyRows.length === 0 ? (
          <InlineNotice tone="info">
            {t('Add at least one year with a return for every weighted group.')}
          </InlineNotice>
        ) : (
          <div className="table-wrap">
            <table className="data-table planner-table">
              <thead>
                <tr>
                  <th>{t('Year')}</th>
                  {enabledGroups.map((group) => (
                    <th key={group}>{pct(groupLabel(t, group))}</th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody>
                {historyRows.map((row, index) => (
                  <tr key={index}>
                    <td>
                      <input
                        className="input"
                        value={row.label}
                        aria-label={t('Year label')}
                        onChange={(event) => updateRow(index, { label: event.target.value })}
                      />
                    </td>
                    {enabledGroups.map((group) => (
                      <td key={group}>
                        <PercentInput
                          value={row.returns[group] ?? null}
                          allowEmpty
                          ariaLabel={t('{year} return for {group}', {
                            year: row.label,
                            group: groupLabel(t, group),
                          })}
                          onChange={(value) =>
                            updateRow(index, {
                              returns: {
                                ...row.returns,
                                ...(value === null
                                  ? { [group]: undefined }
                                  : { [group]: value }),
                              },
                            })
                          }
                        />
                      </td>
                    ))}
                    <td>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setHistoryRows((current) =>
                            current.filter((_, rowIndex) => rowIndex !== index),
                          )
                        }
                      >
                        {t('Remove')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {backtest.status === 'incomplete' && backtest.rows.length > 0 ? (
          <InlineNotice tone="warning">
            {t('Some years are missing returns, so the backtest stops at the first gap.')}
          </InlineNotice>
        ) : null}
        {backtest.finalValue !== null ? (
          <dl className="planner-metric-row">
            <div>
              <dt>{t('Backtest final value')}</dt>
              <dd className="num">{formatMoney(backtest.finalValue, locale)}</dd>
            </div>
            <div>
              <dt>{pct(t('Backtest total return'))}</dt>
              <dd className="num">
                {backtest.totalReturn === null
                  ? '—'
                  : formatPercent(backtest.totalReturn, locale)}
              </dd>
            </div>
            <div>
              <dt>{pct(t('Backtest CAGR'))}</dt>
              <dd className="num">
                {backtest.cagr === null ? '—' : formatPercent(backtest.cagr, locale)}
              </dd>
            </div>
            <div>
              <dt>{t('Best year')}</dt>
              <dd className="num">
                {backtest.best
                  ? `${backtest.best.label} · ${formatPercent(backtest.best.portfolioReturn ?? 0, locale)}`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt>{t('Worst year')}</dt>
              <dd className="num">
                {backtest.worst
                  ? `${backtest.worst.label} · ${formatPercent(backtest.worst.portfolioReturn ?? 0, locale)}`
                  : '—'}
              </dd>
            </div>
          </dl>
        ) : null}
        {backtest.rows.length > 0 ? (
          <div className="table-wrap">
            <table className="data-table planner-table">
              <thead>
                <tr>
                  <th>{t('Year')}</th>
                  <th className="right">{pct(t('Portfolio return'))}</th>
                  <th className="right">{t('Ending value')}</th>
                </tr>
              </thead>
              <tbody>
                {backtest.rows.map((row) => (
                  <tr key={row.label}>
                    <td>{row.label}</td>
                    <td className="right num">
                      {row.portfolioReturn === null
                        ? t('Missing data')
                        : formatPercent(row.portfolioReturn, locale)}
                    </td>
                    <td className="right num">
                      {row.endingValue === null ? '—' : formatMoney(row.endingValue, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Card>

      <p className="muted small">
        {t(
          'Advanced analytics use the scenario allocation and assumptions. Weight for {groups}.',
          {
            groups: ASSET_GROUPS.filter((group) => weightFor(scenario.allocation, group) > 0)
              .map((group) => groupLabel(t, group))
              .join(', '),
          },
        )}
      </p>
    </div>
  )
}
