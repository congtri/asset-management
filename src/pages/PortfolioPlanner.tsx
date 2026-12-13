import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { savePlannerConfig, toPlannerConfig } from '../db/plannerConfig'
import {
  currentNavOf,
  defaultPlannerConfig,
  ledgerAllocation,
  scenarioReturns,
  scenarioSeries,
  computePlannerResult,
  clampShare,
} from '../domain/planner'
import {
  PLANNER_CONFIG_ID,
  PLANNER_SCENARIOS,
  type PlannerConfig,
  type PlannerGroup,
  type PlannerScenario,
} from '../domain/types'
import { formatMoney, formatPercent } from '../domain/money'
import { useI18n } from '../i18n'
import {
  Badge,
  Button,
  Card,
  Field,
  InlineNotice,
  PageHeader,
  Segmented,
} from '../components/ui'
import { MoneyInput, PercentInput } from '../components/planner/inputs'
import { AllocationSliders } from '../components/planner/AllocationSliders'
import { PlannerChart } from '../components/planner/PlannerChart'
import { HelpButton } from '../components/planner/HelpButton'

function Metric({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: 'accent' | 'danger'
}) {
  return (
    <div className="planner-metric">
      <span>{label}</span>
      <strong className={`num ${tone ?? ''}`.trim()}>{value}</strong>
    </div>
  )
}

export function PortfolioPlannerPage() {
  const { t, locale } = useI18n()
  const assets = useLiveQuery(() => db.assets.toArray(), [])
  const liabilities = useLiveQuery(() => db.liabilities.toArray(), [])
  const stored = useLiveQuery(
    async () => (await db.plannerConfig.get(PLANNER_CONFIG_ID)) ?? null,
    [],
  )
  const [config, setConfig] = useState<PlannerConfig | null>(null)
  const [hydrated, setHydrated] = useState(false)
  const [navOverride, setNavOverride] = useState<number | null>(null)
  const [expectedHelp, setExpectedHelp] = useState(false)

  useEffect(() => {
    if (hydrated || stored === undefined || assets === undefined || liabilities === undefined) {
      return
    }
    setConfig(stored ? toPlannerConfig(stored) : defaultPlannerConfig(assets))
    setHydrated(true)
  }, [hydrated, stored, assets, liabilities])

  useEffect(() => {
    if (!hydrated || !config) return
    const timer = window.setTimeout(() => {
      void savePlannerConfig(config)
    }, 200)
    return () => window.clearTimeout(timer)
  }, [config, hydrated])

  const ledgerNav = useMemo(
    () => currentNavOf(assets ?? [], liabilities ?? []),
    [assets, liabilities],
  )
  const currentNav = navOverride ?? ledgerNav
  const result = useMemo(
    () => (config ? computePlannerResult(config, currentNav) : null),
    [config, currentNav],
  )
  const chartSeries = useMemo(
    () =>
      config
        ? PLANNER_SCENARIOS.map((scenario) => ({
            scenario,
            points: scenarioSeries(config, currentNav, scenario),
          }))
        : [],
    [config, currentNav],
  )

  if (!config || !result) {
    return (
      <Card>
        <p className="muted">{t('Loading…')}</p>
      </Card>
    )
  }

  const patch = (next: Partial<Omit<PlannerConfig, 'updatedAt'>>) => {
    setConfig((current) =>
      current ? { ...current, ...next, updatedAt: new Date().toISOString() } : current,
    )
  }

  const chooseScenario = (scenario: PlannerScenario) => {
    patch({ scenario, returns: scenarioReturns(scenario) })
  }

  const changeShare = (group: PlannerGroup, share: number) => {
    setConfig((current) => {
      if (!current) return current
      const next = clampShare(current.allocation, group, share)
      if (Math.abs(next - current.allocation[group]) < 1e-12) return current
      return {
        ...current,
        allocation: { ...current.allocation, [group]: next },
        updatedAt: new Date().toISOString(),
      }
    })
  }

  const resetAllocation = () => {
    patch({ allocation: ledgerAllocation(assets ?? []) })
  }

  const selectedScenario = config.scenario === 'custom' ? 'base' : config.scenario
  const targetInvalid = config.targetNav <= 0
  const navInvalid = currentNav <= 0

  const statusNotice =
    result.status === 'insufficient' ? (
      <InlineNotice tone="warning">
        {t('Not enough data to calculate.')} {navInvalid ? t('Current NAV must be greater than 0.') : null}
      </InlineNotice>
    ) : result.status === 'met' ? (
      <InlineNotice tone="success">
        {t('With this allocation, the target is achievable.')}
      </InlineNotice>
    ) : (
      <InlineNotice tone="danger">
        {t('With this allocation and these assumptions, the target is not met.')}
      </InlineNotice>
    )

  return (
    <>
      <PageHeader
        title={t('Portfolio planner')}
        subtitle={t(
          'Plan toward a target net worth with explicit return, inflation and allocation assumptions.',
        )}
      />

      <div className="planner-page">
        <Card title={t('Goal')}>
          <div className="planner-form-grid">
            <Field label={t('Current NAV')} htmlFor="planner-current-nav">
              <div className="planner-inline-field">
                <MoneyInput
                  id="planner-current-nav"
                  value={currentNav}
                  onChange={(value) => setNavOverride(value)}
                  ariaLabel={t('Current NAV')}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setNavOverride(null)}
                  disabled={navOverride === null}
                >
                  {t('Reset to current')}
                </Button>
              </div>
              {navInvalid ? (
                <p className="field-error">{t('Current NAV must be greater than 0.')}</p>
              ) : null}
            </Field>

            <Field label={t('Target NAV')} htmlFor="planner-target-nav">
              <MoneyInput
                id="planner-target-nav"
                value={config.targetNav}
                onChange={(value) => patch({ targetNav: value })}
                ariaLabel={t('Target NAV')}
              />
              {targetInvalid ? (
                <p className="field-error">{t('Target must be greater than 0.')}</p>
              ) : null}
            </Field>

            <Field label={t('Target type')}>
              <Segmented
                ariaLabel={t('Target type')}
                value={config.targetMode}
                options={[
                  { value: 'real', label: t("Today's purchasing power") },
                  { value: 'nominal', label: t('Nominal (future amount)') },
                ]}
                onChange={(value) => patch({ targetMode: value })}
                fullWidth
              />
            </Field>

            <Field label={t('Years')} htmlFor="planner-years">
              <input
                id="planner-years"
                className="input num"
                type="number"
                min={1}
                max={40}
                step={1}
                value={config.years}
                onChange={(event) => {
                  const next = Number(event.target.value)
                  if (!Number.isFinite(next)) return
                  patch({ years: Math.min(40, Math.max(1, Math.round(next))) })
                }}
              />
            </Field>

            <Field label={t('Inflation')} htmlFor="planner-inflation">
              <PercentInput
                id="planner-inflation"
                value={config.inflationRate}
                onChange={(value) =>
                  patch({ inflationRate: Math.min(0.3, Math.max(0, value ?? 0)) })
                }
                ariaLabel={t('Inflation')}
              />
            </Field>

            <Field label={t('Monthly contribution')} htmlFor="planner-contribution">
              <MoneyInput
                id="planner-contribution"
                value={config.monthlyContribution}
                onChange={(value) => patch({ monthlyContribution: Math.max(0, value) })}
                ariaLabel={t('Monthly contribution')}
              />
            </Field>
          </div>

          <dl className="planner-target-summary">
            <div>
              <dt>{t('Nominal target')}</dt>
              <dd className="num">{formatMoney(result.nominalTarget, locale)}</dd>
            </div>
            <div>
              <dt>{t('Equivalent today')}</dt>
              <dd className="num">{formatMoney(result.equivalentToday, locale)}</dd>
            </div>
          </dl>
          <p className="tool-note">
            {t('Inflation and returns are estimates, not forecasts.')}
          </p>
        </Card>

        <Card
          title={t('Allocation')}
          subtitle={t('The selected scenario changes expected returns only; it does not change the allocation.')}
          actions={
            <Segmented<PlannerScenario | ''>
              ariaLabel={t('Scenario')}
              value={selectedScenario}
              options={[
                { value: 'bear', label: t('Bearish') },
                { value: 'base', label: t('Base') },
                { value: 'bull', label: t('Bullish') },
              ]}
              onChange={(value) => {
                if (value) chooseScenario(value)
              }}
            />
          }
        >
          <AllocationSliders
            allocation={config.allocation}
            currentNav={currentNav}
            onChange={changeShare}
            onReset={resetAllocation}
          />

          <div className="field planner-expectation">
            <div className="planner-field-head">
              <label className="field-label" htmlFor="planner-expected-return">
                {t('Expected return (%/year)')}
              </label>
              <span className="planner-field-tools">
                {result.riskProfile ? (
                  <Badge tone={result.riskProfile === 'risky' ? 'danger' : 'accent'}>
                    {result.riskProfile === 'risky' ? t('Risky') : t('Neutral')}
                  </Badge>
                ) : null}
                <HelpButton
                  label={t('Explain expected return')}
                  expanded={expectedHelp}
                  controls="planner-expected-return-help"
                  onClick={() => setExpectedHelp((open) => !open)}
                />
              </span>
            </div>
            <PercentInput
              id="planner-expected-return"
              value={config.desiredReturn}
              allowEmpty
              onChange={(value) => patch({ desiredReturn: value })}
              ariaLabel={t('Expected return (%/year)')}
            />
            {expectedHelp ? (
              <p className="planner-help" id="planner-expected-return-help">
                {t(
                  'This is the annual return you hope to earn. The tool compares it with the return the current allocation is expected to produce.',
                )}
              </p>
            ) : (
              <p className="field-hint">
                {t(
                  "Used to rate the scenario as neutral or risky. Projections still use the selected scenario's return.",
                )}
              </p>
            )}
          </div>
        </Card>

        <Card title={t('Results')}>
          {statusNotice}

          <div className="planner-result-grid">
            <Metric
              label={t('Required return')}
              value={
                result.requiredReturn === null
                  ? t('Cannot calculate.')
                  : formatPercent(result.requiredReturn, locale)
              }
            />
            <Metric
              label={t('Expected return of allocation')}
              value={
                result.expectedReturn === null
                  ? '—'
                  : formatPercent(result.expectedReturn, locale)
              }
            />
            <Metric
              label={t('Projected NAV after {years} years', { years: config.years })}
              value={
                result.projectedNav === null ? '—' : formatMoney(result.projectedNav, locale)
              }
            />
            <Metric
              label={t('Gap to target')}
              value={result.gap === null ? '—' : formatMoney(result.gap, locale, { signed: true })}
              tone={result.gap !== null && result.gap < 0 ? 'danger' : 'accent'}
            />
            <Metric
              label={t('Estimated volatility')}
              value={
                result.volatility === null
                  ? '—'
                  : formatPercent(result.volatility, locale)
              }
            />
            {result.riskProfile ? (
              <Metric
                label={t('Risk profile')}
                value={result.riskProfile === 'risky' ? t('Risky') : t('Neutral')}
                tone={result.riskProfile === 'risky' ? 'danger' : 'accent'}
              />
            ) : null}
            {result.gap !== null &&
            result.gap < 0 &&
            result.contributionNeeded !== null ? (
              <Metric
                label={t('Monthly contribution needed')}
                value={formatMoney(result.contributionNeeded, locale)}
              />
            ) : null}
          </div>

          {result.riskProfile === 'risky' &&
          result.desiredReturn !== null &&
          result.expectedReturn !== null ? (
            <p className="tool-note">
              {t(
                'Your expected return of {desired} is above the {expected} this allocation is expected to produce, so this scenario is risky.',
                {
                  desired: formatPercent(result.desiredReturn, locale),
                  expected: formatPercent(result.expectedReturn, locale),
                },
              )}
            </p>
          ) : result.riskProfile === 'neutral' &&
            result.desiredReturn !== null &&
            result.expectedReturn !== null ? (
            <p className="tool-note">
              {t(
                'Your expected return of {desired} is in line with the {expected} this allocation is expected to produce, so this scenario is neutral.',
                {
                  desired: formatPercent(result.desiredReturn, locale),
                  expected: formatPercent(result.expectedReturn, locale),
                },
              )}
            </p>
          ) : null}

          {result.drawdown === null ? null : (
            <>
              <p className="tool-note">
                {t(
                  'If markets fall sharply in line with the volatility assumptions, NAV could fall by about {value}.',
                  { value: formatPercent(result.drawdown, locale) },
                )}
              </p>
              <p className="tool-note">
                {t('This is not a maximum drawdown, a probability, or a forecast.')}
              </p>
            </>
          )}

          {result.status === 'insufficient' ? null : (
            <PlannerChart
              series={chartSeries}
              target={result.nominalTarget}
              years={config.years}
              selected={selectedScenario}
            />
          )}
        </Card>

        <Card>
          <p className="tool-note">
            {t(
              'This is an illustrative model based on assumptions. It is not a forecast or a guarantee of returns.',
            )}
          </p>
          <p className="tool-note">
            {t(
              'Real estate and gold are not quickly convertible to cash. Transaction costs and taxes are not included.',
            )}
          </p>
          <p className="tool-note">
            {t('Assumes the full NAV is allocated according to the chosen shares.')}
          </p>
        </Card>
      </div>
    </>
  )
}
