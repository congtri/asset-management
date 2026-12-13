import { useEffect, useMemo, useState } from 'react'
import {
  ASSET_GROUPS,
  type PortfolioBaseline,
  type PortfolioPlan,
  type PortfolioScenario,
} from '../../domain/types'
import { formatMoney, formatPercent } from '../../domain/money'
import {
  expectedAnnualReturn,
  portfolioVolatility,
  weightFor,
} from '../../domain/portfolioAllocation'
import { requiredReturn } from '../../domain/portfolioPlanning'
import { calculateScenarioResult } from '../../domain/portfolioSimulation'
import { stressTestBaseline } from '../../domain/portfolioPlanningRisk'
import { useI18n } from '../../i18n'
import { Card, Field, InlineNotice } from '../ui'
import { goalStatusLabel, groupLabel } from './helpers'
import { PercentInput } from './inputs'

interface ComparisonMetrics {
  scenario: PortfolioScenario
  expected: number | null
  volatility: number | null
  projected: number
  gap: number
  goalStatus: string
  liquidWeight: number
  required: number | null
  stressImpact: number
}

export function ScenarioComparison({
  plan,
  baselines,
  scenarios,
  activeScenarioId,
}: {
  plan: PortfolioPlan
  baselines: PortfolioBaseline[]
  scenarios: PortfolioScenario[]
  activeScenarioId?: string
}) {
  const { t, locale } = useI18n()
  const pct = (label: string) => `${label} (%)`
  const ordered = useMemo(
    () => [...scenarios].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [scenarios],
  )
  const [leftId, setLeftId] = useState(
    activeScenarioId ?? ordered[0]?.id ?? '',
  )
  const [rightId, setRightId] = useState(
    ordered.find((entry) => entry.id !== (activeScenarioId ?? ordered[0]?.id))?.id ?? '',
  )
  const [stockShock, setStockShock] = useState(0)

  useEffect(() => {
    setLeftId(activeScenarioId ?? ordered[0]?.id ?? '')
    setRightId(ordered.find((entry) => entry.id !== (activeScenarioId ?? ordered[0]?.id))?.id ?? '')
  }, [activeScenarioId, ordered])

  const metrics = (scenario: PortfolioScenario | undefined): ComparisonMetrics | null => {
    if (!scenario) return null
    const baseline = baselines.find((entry) => entry.id === scenario.baselineId)
    if (!baseline) return null
    const calculation = calculateScenarioResult({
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
    })
    const required = requiredReturn(baseline, scenario.objective)
    const liquidWeight = ASSET_GROUPS.reduce(
      (sum, group) => {
        const assumption = scenario.assumptions.assetGroups.find(
          (entry) => entry.group === group,
        )
        return sum + (assumption?.liquidity === 'high' ? weightFor(scenario.allocation, group) : 0)
      },
      0,
    )
    const stress = stressTestBaseline(baseline, { stocks: stockShock })
    return {
      scenario,
      expected: expectedAnnualReturn(
        scenario.allocation,
        scenario.assumptions.assetGroups,
      ),
      volatility: portfolioVolatility(
        scenario.allocation,
        scenario.assumptions.assetGroups,
        scenario.assumptions.correlations,
      ),
      projected: calculation.result.projectedNavAtTargetDate.base,
      gap: calculation.result.goalGapAtTargetDate.base,
      goalStatus: goalStatusLabel(t, calculation.result.goalStatus.base),
      liquidWeight,
      required: required.requiredAnnualReturn,
      stressImpact: stress.impact,
    }
  }

  const leftScenario = scenarios.find((entry) => entry.id === leftId)
  const rightScenario = scenarios.find((entry) => entry.id === rightId)
  const left = metrics(leftScenario)
  const right = metrics(rightScenario)

  if (ordered.length < 2) {
    return (
      <Card>
        <InlineNotice tone="info">
          {t('Create at least two scenarios to compare them side by side.')}
        </InlineNotice>
      </Card>
    )
  }

  const rows: Array<{ label: string; left: string; right: string }> = [
    {
      label: t('Projected NAV (Base)'),
      left: left ? formatMoney(left.projected, locale) : '—',
      right: right ? formatMoney(right.projected, locale) : '—',
    },
    {
      label: t('Gap to target (Base)'),
      left: left ? formatMoney(left.gap, locale, { signed: true }) : '—',
      right: right ? formatMoney(right.gap, locale, { signed: true }) : '—',
    },
    {
      label: t('Goal status'),
      left: left?.goalStatus ?? '—',
      right: right?.goalStatus ?? '—',
    },
    {
      label: pct(t('Required annual return')),
      left: left?.required === null || left?.required === undefined ? '—' : formatPercent(left.required, locale),
      right:
        right?.required === null || right?.required === undefined
          ? '—'
          : formatPercent(right.required, locale),
    },
    {
      label: pct(t('Expected annual return')),
      left: left?.expected === null || left?.expected === undefined ? '—' : formatPercent(left.expected, locale),
      right:
        right?.expected === null || right?.expected === undefined
          ? '—'
          : formatPercent(right.expected, locale),
    },
    {
      label: pct(t('Portfolio volatility')),
      left: left?.volatility === null || left?.volatility === undefined ? '—' : formatPercent(left.volatility, locale),
      right:
        right?.volatility === null || right?.volatility === undefined
          ? '—'
          : formatPercent(right.volatility, locale),
    },
    {
      label: pct(t('Liquid target allocation')),
      left: left ? formatPercent(left.liquidWeight, locale) : '—',
      right: right ? formatPercent(right.liquidWeight, locale) : '—',
    },
    {
      label: t('Stress impact'),
      left: left ? formatMoney(left.stressImpact, locale, { signed: true }) : '—',
      right: right ? formatMoney(right.stressImpact, locale, { signed: true }) : '—',
    },
    {
      label: t('Optimization status'),
      left: leftScenario?.optimization
        ? t(
            leftScenario.optimization.status === 'feasible'
              ? 'Feasible'
              : leftScenario.optimization.status === 'infeasible'
                ? 'Infeasible'
                : leftScenario.optimization.status === 'error'
                  ? 'Error'
                  : 'Not run',
          )
        : t('Not run'),
      right: rightScenario?.optimization
        ? t(
            rightScenario.optimization.status === 'feasible'
              ? 'Feasible'
              : rightScenario.optimization.status === 'infeasible'
                ? 'Infeasible'
                : rightScenario.optimization.status === 'error'
                  ? 'Error'
                  : 'Not run',
          )
        : t('Not run'),
    },
  ]

  return (
    <div className="planner-stack">
      <Card
        title={t('Compare scenarios')}
        subtitle={t('Each scenario keeps the inputs it was saved with.')}
      >
        <div className="planner-compare-pickers">
          <Field label={t('Scenario A')} htmlFor="planner-compare-left">
            <select
              id="planner-compare-left"
              className="input"
              value={leftId}
              onChange={(event) => setLeftId(event.target.value)}
            >
              {ordered.map((scenario) => (
                <option key={scenario.id} value={scenario.id}>
                  {scenario.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Scenario B')} htmlFor="planner-compare-right">
            <select
              id="planner-compare-right"
              className="input"
              value={rightId}
              onChange={(event) => setRightId(event.target.value)}
            >
              {ordered.map((scenario) => (
                <option key={scenario.id} value={scenario.id}>
                  {scenario.name}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label={pct(t('Stocks shock for comparison'))}
            htmlFor="planner-compare-shock"
            hint={t('Applied to both scenarios using their own baselines.')}
          >
            <PercentInput
              id="planner-compare-shock"
              value={stockShock}
              onChange={(value) => setStockShock(Math.max(-1, value ?? 0))}
            />
          </Field>
        </div>
      </Card>

      <Card title={t('Side-by-side')} padded={false}>
        <div className="table-wrap">
          <table className="data-table planner-table">
            <thead>
              <tr>
                <th>{t('Metric')}</th>
                <th className="right">{leftScenario?.name ?? t('Scenario A')}</th>
                <th className="right">{rightScenario?.name ?? t('Scenario B')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label}>
                  <td>{row.label}</td>
                  <td className="right num">{row.left}</td>
                  <td className="right num">{row.right}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title={t('Target allocation weights')} padded={false}>
        <div className="table-wrap">
          <table className="data-table planner-table">
            <thead>
              <tr>
                <th>{t('Group')}</th>
                <th className="right">{leftScenario?.name ?? t('Scenario A')}</th>
                <th className="right">{rightScenario?.name ?? t('Scenario B')}</th>
              </tr>
            </thead>
            <tbody>
              {ASSET_GROUPS.map((group) => (
                <tr key={group}>
                  <td>{groupLabel(t, group)}</td>
                  <td className="right num">
                    {leftScenario
                      ? formatPercent(weightFor(leftScenario.allocation, group), locale)
                      : '—'}
                  </td>
                  <td className="right num">
                    {rightScenario
                      ? formatPercent(weightFor(rightScenario.allocation, group), locale)
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="muted small">
        {t('Comparing {plan}. Both scenarios must use a saved baseline.', { plan: plan.name })}
      </p>
    </div>
  )
}
