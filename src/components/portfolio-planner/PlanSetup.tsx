import { useEffect, useState } from 'react'
import {
  ASSET_GROUPS,
  type AssetGroup,
  type AssetGroupAssumption,
  type LiquidityLevel,
  type AdvancedPlanningAssumptions,
  type PlanningBaselineAsset,
  type PlanningObjective,
  type PlanningRiskProfile,
  type PlanningRiskProfileName,
  type PortfolioBaseline,
  type PortfolioPlan,
  type PortfolioScenario,
  type PortfolioScenarioAssumptions,
} from '../../domain/types'
import {
  defaultAdvancedAssumptions,
  illustrativeCorrelations,
  pairKey,
  riskPreset,
} from '../../domain/portfolioPlanning'
import { formatMoney } from '../../domain/money'
import { formatDate } from '../../domain/periods'
import { useI18n } from '../../i18n'
import { Button, Card, ConfirmDialog, Field, InlineNotice, Segmented } from '../ui'
import { groupLabel, liquidityLabel } from './helpers'
import { MoneyInput, PercentInput } from './inputs'
import { TemplatePreview } from './TemplatePreview'
import { PORTFOLIO_TEMPLATES, portfolioTemplate } from '../../domain/portfolioTemplates'

const LIQUIDITY_OPTIONS: LiquidityLevel[] = ['high', 'medium', 'low']

export function PlanSetup({
  plan,
  baseline,
  scenario,
  busy,
  onSaveInputs,
  onBaselineGroupPolicy,
  onRefreshBaseline,
  onApplyTemplate,
  onViewResults,
}: {
  plan: PortfolioPlan
  baseline: PortfolioBaseline
  scenario: PortfolioScenario
  busy?: boolean
  onSaveInputs: (
    objective: PlanningObjective,
    riskProfile: PlanningRiskProfile,
    assumptions: PortfolioScenarioAssumptions,
    details: { name: string; description: string },
    advanced: AdvancedPlanningAssumptions,
  ) => Promise<void> | void
  onBaselineGroupPolicy: (
    group: AssetGroup,
    patch: Partial<Pick<PlanningBaselineAsset, 'investable' | 'liquidity' | 'exclusionNote'>>,
  ) => void
  onRefreshBaseline: () => void
  onApplyTemplate: (id: PlanningRiskProfileName) => void
  onViewResults: () => void
}) {
  const { t, locale } = useI18n()
  const pct = (label: string) => `${label} (%)`
  const [name, setName] = useState(plan.name)
  const [description, setDescription] = useState(plan.description ?? '')
  const [objective, setObjective] = useState<PlanningObjective>(plan.objective)
  const [riskProfile, setRiskProfile] = useState<PlanningRiskProfile>(plan.riskProfile)
  const [assumptions, setAssumptions] = useState<PortfolioScenarioAssumptions>(
    scenario.assumptions,
  )
  const [advanced, setAdvanced] = useState<AdvancedPlanningAssumptions>(
    scenario.advanced ?? defaultAdvancedAssumptions(),
  )
  const [templateChoice, setTemplateChoice] = useState<PlanningRiskProfileName>(
    plan.riskProfile.profile,
  )
  const [pendingTemplate, setPendingTemplate] = useState<PlanningRiskProfileName | null>(null)

  useEffect(() => {
    setName(plan.name)
    setDescription(plan.description ?? '')
    setObjective(plan.objective)
    setRiskProfile(plan.riskProfile)
    setAssumptions(scenario.assumptions)
    setAdvanced(scenario.advanced ?? defaultAdvancedAssumptions())
    setTemplateChoice(plan.riskProfile.profile)
  }, [plan.id, plan.updatedAt, scenario.id, scenario.updatedAt])

  const enabledGroups = assumptions.assetGroups
    .filter((entry) => entry.enabled)
    .map((entry) => entry.group)
  const correlationPairs: Array<[AssetGroup, AssetGroup]> = []
  for (let i = 0; i < enabledGroups.length; i += 1) {
    for (let j = i + 1; j < enabledGroups.length; j += 1) {
      correlationPairs.push([enabledGroups[i], enabledGroups[j]])
    }
  }

  const baselineGroups = ASSET_GROUPS.map((group) => {
    const assets = baseline.assets.filter((asset) => asset.group === group)
    const firstLiquidity = assets[0]?.liquidity
    return {
      group,
      count: assets.length,
      value: assets.reduce((sum, asset) => sum + asset.value, 0),
      investableCount: assets.filter((asset) => asset.investable).length,
      uniformLiquidity:
        assets.length > 0 && assets.every((asset) => asset.liquidity === firstLiquidity)
          ? firstLiquidity
          : null,
    }
  }).filter((entry) => entry.count > 0)

  const updateAssumption = (
    group: AssetGroup,
    patch: Partial<AssetGroupAssumption>,
  ) => {
    setAssumptions((current) => ({
      ...current,
      assetGroups: current.assetGroups.map((entry) =>
        entry.group === group ? { ...entry, ...patch } : entry,
      ),
    }))
  }

  const updateMarketReturn = (
    market: 'bull' | 'base' | 'bear',
    group: AssetGroup,
    value: number | null,
  ) => {
    setAssumptions((current) => {
      const next = { ...current.marketReturns[market] }
      if (value === null) delete next[group]
      else next[group] = value
      return {
        ...current,
        marketReturns: { ...current.marketReturns, [market]: next },
      }
    })
  }

  const setNonInvestableGrowth = (group: AssetGroup, value: number | null) => {
    setAdvanced((current) => ({
      ...current,
      nonInvestableGrowth: { ...current.nonInvestableGrowth, [group]: value ?? 0 },
    }))
  }

  const setLiability = (
    patch: Partial<AdvancedPlanningAssumptions['liability']>,
  ) => {
    setAdvanced((current) => ({
      ...current,
      liability: { ...current.liability, ...patch },
    }))
  }

  const setMonteCarlo = (
    patch: Partial<AdvancedPlanningAssumptions['monteCarlo']>,
  ) => {
    setAdvanced((current) => ({
      ...current,
      monteCarlo: { ...current.monteCarlo, ...patch },
    }))
  }

  const correlationFor = (a: AssetGroup, b: AssetGroup): number | null => {
    const key = pairKey(a, b)
    const match = assumptions.correlations.find(
      (entry) => pairKey(entry.groupA, entry.groupB) === key,
    )
    return match ? match.correlation : null
  }

  const setCorrelation = (a: AssetGroup, b: AssetGroup, value: number | null) => {
    setAssumptions((current) => {
      const key = pairKey(a, b)
      const rest = current.correlations.filter(
        (entry) => pairKey(entry.groupA, entry.groupB) !== key,
      )
      if (value === null) return { ...current, correlations: rest }
      const [groupA, groupB] = key.split('|') as [AssetGroup, AssetGroup]
      return { ...current, correlations: [...rest, { groupA, groupB, correlation: value }] }
    })
  }

  const submitSetup = () =>
    onSaveInputs(
      objective,
      riskProfile,
      assumptions,
      { name: name.trim(), description: description.trim() },
      advanced,
    )

  const viewResults = async () => {
    if (!name.trim()) return
    await submitSetup()
    onViewResults()
  }

  return (
    <div className="planner-stack">
      <Card title={t('Plan details')}>
        <div className="planner-form-grid">
          <Field label={t('Plan name')} htmlFor="planner-plan-name">
            <input
              id="planner-plan-name"
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field
            label={t('Description')}
            htmlFor="planner-plan-description"
            hint={t('Optional')}
          >
            <textarea
              id="planner-plan-description"
              className="input"
              rows={2}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
        </div>
      </Card>

      <Card
        title={t('Suggested package')}
        subtitle={t(
          'Start from a Vietnam-market reference allocation, then adjust every value.',
        )}
      >
        <div className="planner-form-grid">
          <Field label={t('Risk appetite')} htmlFor="planner-template-appetite">
            <Segmented
              ariaLabel={t('Risk appetite')}
              fullWidth
              value={templateChoice}
              options={PORTFOLIO_TEMPLATES.map((template) => ({
                value: template.id,
                label: t(template.nameKey),
              }))}
              onChange={setTemplateChoice}
            />
          </Field>
        </div>
        <TemplatePreview template={portfolioTemplate(templateChoice)} />
        <div className="planner-card-actions">
          <Button variant="soft" onClick={() => setPendingTemplate(templateChoice)}>
            {t('Apply suggested package')}
          </Button>
          <span className="muted small">
            {t('Replaces the current allocation, assumptions and risk profile.')}
          </span>
        </div>
      </Card>

      <Card
        title={t('Objective')}
        subtitle={t('The plan targets total net worth, not only investable assets.')}
      >
        <div className="planner-form-grid">
          <Field label={t('Target type')} htmlFor="planner-target-type">
            <Segmented
              ariaLabel={t('Target type')}
              fullWidth
              value={objective.targetType}
              options={[
                { value: 'nominal', label: t('Nominal') },
                { value: 'real', label: t('Real') },
              ]}
              onChange={(value) => setObjective({ ...objective, targetType: value })}
            />
          </Field>
          <Field label={t('Target NAV')} htmlFor="planner-target-nav">
            <MoneyInput
              id="planner-target-nav"
              value={objective.targetNav}
              onChange={(value) => setObjective({ ...objective, targetNav: value })}
            />
          </Field>
          <Field label={t('Target date')} htmlFor="planner-target-date">
            <input
              id="planner-target-date"
              className="input"
              type="date"
              value={objective.targetDate}
              onChange={(event) =>
                setObjective({ ...objective, targetDate: event.target.value })
              }
            />
          </Field>
          <Field
            label={pct(t('Inflation rate'))}
            htmlFor="planner-inflation"
            hint={t('Effective annual rate used when the target is real.')}
          >
            <PercentInput
              id="planner-inflation"
              value={objective.inflationRate}
              onChange={(value) =>
                setObjective({ ...objective, inflationRate: value ?? 0 })
              }
            />
          </Field>
          <Field label={t('Monthly contribution')} htmlFor="planner-contribution">
            <MoneyInput
              id="planner-contribution"
              value={objective.monthlyContribution}
              onChange={(value) =>
                setObjective({ ...objective, monthlyContribution: value })
              }
            />
          </Field>
          <Field
            label={pct(t('Contribution growth rate'))}
            htmlFor="planner-contribution-growth"
            hint={t('Effective annual growth of the contribution.')}
          >
            <PercentInput
              id="planner-contribution-growth"
              value={objective.contributionGrowthRate}
              onChange={(value) =>
                setObjective({ ...objective, contributionGrowthRate: value ?? 0 })
              }
            />
          </Field>
          <Field label={t('Contribution timing')} htmlFor="planner-contribution-timing">
            <Segmented
              ariaLabel={t('Contribution timing')}
              fullWidth
              value={objective.contributionTiming}
              options={[
                { value: 'beginning_of_month', label: t('Beginning of month') },
                { value: 'end_of_month', label: t('End of month') },
              ]}
              onChange={(value) =>
                setObjective({ ...objective, contributionTiming: value })
              }
            />
          </Field>
        </div>
      </Card>

      <Card
        title={t('Risk profile')}
        subtitle={t('Risk limits are planning constraints, not guarantees.')}
      >
        <div className="planner-form-grid">
          <Field label={t('Profile')} htmlFor="planner-risk-profile">
            <Segmented
              ariaLabel={t('Profile')}
              fullWidth
              value={riskProfile.profile}
              options={[
                { value: 'conservative', label: t('Conservative') },
                { value: 'moderate', label: t('Moderate') },
                { value: 'aggressive', label: t('Aggressive') },
              ]}
              onChange={(value) => setRiskProfile(riskPreset(value))}
            />
          </Field>
          <Field label={pct(t('Target annual volatility'))} htmlFor="planner-volatility">
            <PercentInput
              id="planner-volatility"
              value={riskProfile.targetAnnualVolatility}
              onChange={(value) =>
                setRiskProfile({ ...riskProfile, targetAnnualVolatility: value ?? 0 })
              }
            />
          </Field>
          <Field label={pct(t('Maximum drawdown tolerance'))} htmlFor="planner-drawdown">
            <PercentInput
              id="planner-drawdown"
              value={riskProfile.maximumDrawdownTolerance}
              onChange={(value) =>
                setRiskProfile({ ...riskProfile, maximumDrawdownTolerance: value ?? 0 })
              }
            />
          </Field>
          <Field label={pct(t('Minimum liquid allocation'))} htmlFor="planner-min-liquid">
            <PercentInput
              id="planner-min-liquid"
              value={riskProfile.minimumLiquidAllocation}
              onChange={(value) =>
                setRiskProfile({ ...riskProfile, minimumLiquidAllocation: value ?? 0 })
              }
            />
          </Field>
          <Field
            label={pct(t('Maximum illiquid allocation'))}
            htmlFor="planner-max-illiquid"
            hint={t('Leave blank for no limit.')}
          >
            <PercentInput
              id="planner-max-illiquid"
              value={riskProfile.maximumIlliquidAllocation ?? null}
              allowEmpty
              onChange={(value) =>
                setRiskProfile({
                  ...riskProfile,
                  maximumIlliquidAllocation: value === null ? undefined : value,
                })
              }
            />
          </Field>
          <Field label={t('Capital preservation priority')} htmlFor="planner-preservation">
            <Segmented
              ariaLabel={t('Capital preservation priority')}
              fullWidth
              value={riskProfile.capitalPreservation}
              options={[
                { value: 'low', label: t('Low') },
                { value: 'medium', label: t('Medium') },
                { value: 'high', label: t('High') },
              ]}
              onChange={(value) =>
                setRiskProfile({ ...riskProfile, capitalPreservation: value })
              }
            />
          </Field>
        </div>
      </Card>

      <Card
        className="planner-action-card"
        title={t('Baseline asset classification')}
        subtitle={t(
          'Classify each asset group once. Changes apply to every holding in the group and never change the asset record.',
        )}
        actions={
          <Button size="sm" variant="soft" onClick={onRefreshBaseline} loading={busy}>
            {t('Refresh baseline')}
          </Button>
        }
      >
        <p className="muted small planner-baseline-meta">
          {t('Captured {date} from active assets and liabilities.', {
            date: formatDate(baseline.capturedAt.slice(0, 10), locale),
          })}
        </p>
        {baselineGroups.length === 0 ? (
          <InlineNotice tone="warning">{t('The baseline has no active assets.')}</InlineNotice>
        ) : (
          <div className="table-wrap">
            <table className="data-table planner-table planner-baseline-table">
              <thead>
                <tr>
                  <th>{t('Group')}</th>
                  <th className="right">{t('Value')}</th>
                  <th>{t('Investable')}</th>
                  <th>{t('Liquidity')}</th>
                </tr>
              </thead>
              <tbody>
                {baselineGroups.map((entry) => {
                  const allInvestable = entry.investableCount === entry.count
                  const someInvestable = entry.investableCount > 0
                  return (
                    <tr key={entry.group}>
                      <td className="planner-group-cell">
                        <strong>{groupLabel(t, entry.group)}</strong>
                        <span className="muted small">
                          {' · '}
                          {t('{count} holdings', { count: entry.count })}
                        </span>
                      </td>
                      <td className="right num">{formatMoney(entry.value, locale)}</td>
                      <td>
                        <label className="planner-check">
                          <input
                            type="checkbox"
                            checked={allInvestable}
                            ref={(node) => {
                              if (node) node.indeterminate = someInvestable && !allInvestable
                            }}
                            aria-label={t('Baseline investable for {group}', {
                              group: groupLabel(t, entry.group),
                            })}
                            onChange={(event) =>
                              onBaselineGroupPolicy(entry.group, {
                                investable: event.target.checked,
                              })
                            }
                          />
                          <span>
                            {allInvestable
                              ? t('Yes')
                              : someInvestable
                                ? t('Mixed')
                                : t('No')}
                          </span>
                        </label>
                      </td>
                      <td>
                        <select
                          className="input planner-liquidity-select"
                          aria-label={t('Baseline liquidity for {group}', {
                            group: groupLabel(t, entry.group),
                          })}
                          value={entry.uniformLiquidity ?? ''}
                          onChange={(event) =>
                            onBaselineGroupPolicy(entry.group, {
                              liquidity: event.target.value as LiquidityLevel,
                            })
                          }
                        >
                          {entry.uniformLiquidity === null ? (
                            <option value="" disabled>
                              {t('Mixed')}
                            </option>
                          ) : null}
                          {LIQUIDITY_OPTIONS.map((option) => (
                            <option key={option} value={option}>
                              {liquidityLabel(t, option)}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <dl className="planner-metric-row">
          <div>
            <dt>{t('Total assets')}</dt>
            <dd className="num">{formatMoney(baseline.totals.totalAssets, locale)}</dd>
          </div>
          <div>
            <dt>{t('Total liabilities')}</dt>
            <dd className="num">{formatMoney(baseline.totals.totalLiabilities, locale)}</dd>
          </div>
          <div>
            <dt>{t('Net worth')}</dt>
            <dd className="num">{formatMoney(baseline.totals.totalNav, locale)}</dd>
          </div>
          <div>
            <dt>{t('Investable asset value')}</dt>
            <dd className="num">{formatMoney(baseline.totals.investableAssetValue, locale)}</dd>
          </div>
          <div>
            <dt>{t('Liquid asset value')}</dt>
            <dd className="num">{formatMoney(baseline.totals.liquidAssetValue, locale)}</dd>
          </div>
        </dl>
      </Card>

      <Card
        title={t('Asset-class assumptions')}
        subtitle={t('Blank assumptions stay blank until you enter or accept a labeled preset.')}
      >
        <div className="table-wrap">
          <table className="data-table planner-table planner-assumptions-table">
            <thead>
              <tr>
                <th>{t('Group')}</th>
                <th>{t('Enabled')}</th>
                <th>{pct(t('Expected return'))}</th>
                <th>{pct(t('Volatility'))}</th>
                <th>{pct(t('Min weight'))}</th>
                <th>{pct(t('Max weight'))}</th>
                <th>{t('Liquidity')}</th>
              </tr>
            </thead>
            <tbody>
              {assumptions.assetGroups.map((entry) => (
                <tr key={entry.group}>
                  <td className="planner-group-cell">
                    <strong>{groupLabel(t, entry.group)}</strong>
                  </td>
                  <td>
                    <label className="planner-check">
                      <input
                        type="checkbox"
                        checked={entry.enabled}
                        onChange={(event) =>
                          updateAssumption(entry.group, { enabled: event.target.checked })
                        }
                      />
                      <span>{entry.enabled ? t('Yes') : t('No')}</span>
                    </label>
                  </td>
                  <td>
                    <PercentInput
                      value={entry.expectedAnnualReturn}
                      allowEmpty
                      ariaLabel={t('Expected return for {group}', {
                        group: groupLabel(t, entry.group),
                      })}
                      onChange={(value) =>
                        updateAssumption(entry.group, { expectedAnnualReturn: value })
                      }
                    />
                  </td>
                  <td>
                    <PercentInput
                      value={entry.annualVolatility}
                      allowEmpty
                      ariaLabel={t('Volatility for {group}', {
                        group: groupLabel(t, entry.group),
                      })}
                      onChange={(value) =>
                        updateAssumption(entry.group, { annualVolatility: value })
                      }
                    />
                  </td>
                  <td>
                    <PercentInput
                      value={entry.minimumWeight}
                      ariaLabel={t('Minimum weight for {group}', {
                        group: groupLabel(t, entry.group),
                      })}
                      onChange={(value) =>
                        updateAssumption(entry.group, { minimumWeight: value ?? 0 })
                      }
                    />
                  </td>
                  <td>
                    <PercentInput
                      value={entry.maximumWeight}
                      ariaLabel={t('Maximum weight for {group}', {
                        group: groupLabel(t, entry.group),
                      })}
                      onChange={(value) =>
                        updateAssumption(entry.group, { maximumWeight: value ?? 0 })
                      }
                    />
                  </td>
                  <td>
                    <select
                      className="input planner-liquidity-select"
                      aria-label={t('Liquidity for {group}', {
                        group: groupLabel(t, entry.group),
                      })}
                      value={entry.liquidity}
                      onChange={(event) =>
                        updateAssumption(entry.group, {
                          liquidity: event.target.value as LiquidityLevel,
                        })
                      }
                    >
                      {LIQUIDITY_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {liquidityLabel(t, option)}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card
        title={t('Market paths')}
        subtitle={t('Each path is a deterministic illustration, not a forecast.')}
      >
        <div className="table-wrap">
          <table className="data-table planner-table">
            <thead>
              <tr>
                <th>{t('Group')}</th>
                <th>{pct(t('Bull'))}</th>
                <th>{pct(t('Base'))}</th>
                <th>{pct(t('Bear'))}</th>
              </tr>
            </thead>
            <tbody>
              {assumptions.assetGroups
                .filter((entry) => entry.enabled)
                .map((entry) => (
                  <tr key={entry.group}>
                    <td className="planner-group-cell">
                      <strong>{groupLabel(t, entry.group)}</strong>
                    </td>
                    {(['bull', 'base', 'bear'] as const).map((market) => (
                      <td key={market}>
                        <PercentInput
                          value={assumptions.marketReturns[market][entry.group] ?? null}
                          allowEmpty
                          ariaLabel={t('{market} return for {group}', {
                            market: t(market === 'bull' ? 'Bull' : market === 'base' ? 'Base' : 'Bear'),
                            group: groupLabel(t, entry.group),
                          })}
                          onChange={(value) => updateMarketReturn(market, entry.group, value)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card
        className="planner-action-card"
        title={t('Correlations')}
        subtitle={t('Correlations are required before risk calculations. Missing pairs stay missing.')}
        actions={
          <Button
            size="sm"
            variant="soft"
            onClick={() =>
              setAssumptions((current) => ({
                ...current,
                correlations: illustrativeCorrelations(
                  current.assetGroups.filter((entry) => entry.enabled).map((entry) => entry.group),
                ),
              }))
            }
          >
            {t('Apply illustrative preset')}
          </Button>
        }
      >
        <InlineNotice tone="info">
          {t(
            'The illustrative preset is editable sample data provided by the app, not a market forecast.',
          )}
        </InlineNotice>
        {correlationPairs.length === 0 ? (
          <p className="muted small">{t('Enable at least two asset groups to set correlations.')}</p>
        ) : (
          <div className="planner-correlation-grid">
            {correlationPairs.map(([a, b]) => (
              <Field
                key={pairKey(a, b)}
                label={pct(`${groupLabel(t, a)} · ${groupLabel(t, b)}`)}
                htmlFor={`corr-${pairKey(a, b)}`}
              >
                <PercentInput
                  id={`corr-${pairKey(a, b)}`}
                  value={correlationFor(a, b)}
                  allowEmpty
                  onChange={(value) => setCorrelation(a, b, value)}
                />
              </Field>
            ))}
          </div>
        )}
      </Card>

      <Card
        title={t('Advanced assumptions')}
        subtitle={t(
          'Optional. Zero or blank values keep the simple deterministic model.',
        )}
      >
        <div className="planner-form-grid">
          <Field
            label={pct(t('Real estate annual growth'))}
            htmlFor="planner-realestate-growth"
            hint={t('Applied to non-investable real estate during projections.')}
          >
            <PercentInput
              id="planner-realestate-growth"
              value={advanced.nonInvestableGrowth.realEstate ?? null}
              allowEmpty
              onChange={(value) => setNonInvestableGrowth('realEstate', value)}
            />
          </Field>
          <Field
            label={pct(t('Other non-investable growth'))}
            htmlFor="planner-other-growth"
          >
            <PercentInput
              id="planner-other-growth"
              value={advanced.nonInvestableGrowth.other ?? null}
              allowEmpty
              onChange={(value) => setNonInvestableGrowth('other', value)}
            />
          </Field>
          <Field
            label={pct(t('Liability annual interest rate'))}
            htmlFor="planner-liability-rate"
          >
            <PercentInput
              id="planner-liability-rate"
              value={advanced.liability.annualInterestRate}
              onChange={(value) => setLiability({ annualInterestRate: value ?? 0 })}
            />
          </Field>
          <Field
            label={t('Liability monthly payment')}
            htmlFor="planner-liability-payment"
            hint={t('Set to zero to keep liabilities unchanged.')}
          >
            <MoneyInput
              id="planner-liability-payment"
              value={advanced.liability.monthlyPayment}
              onChange={(value) => setLiability({ monthlyPayment: value })}
            />
          </Field>
          <Field
            label={pct(t('Sell tax rate'))}
            htmlFor="planner-sell-tax"
            hint={t('Applied to estimated sell amounts in the action plan.')}
          >
            <PercentInput
              id="planner-sell-tax"
              value={advanced.sellTaxRate}
              onChange={(value) =>
                setAdvanced((current) => ({ ...current, sellTaxRate: value ?? 0 }))
              }
            />
          </Field>
          <Field label={t('Monte Carlo trials')} htmlFor="planner-mc-trials">
            <input
              id="planner-mc-trials"
              className="input num"
              type="number"
              min={100}
              max={10000}
              step={100}
              value={advanced.monteCarlo.trials}
              onChange={(event) =>
                setMonteCarlo({
                  trials: Math.max(1, Math.min(20000, Number(event.target.value) || 1)),
                })
              }
            />
          </Field>
          <Field
            label={t('Monte Carlo seed')}
            htmlFor="planner-mc-seed"
            hint={t('The same seed reproduces the same simulated paths.')}
          >
            <input
              id="planner-mc-seed"
              className="input num"
              type="number"
              step={1}
              value={advanced.monteCarlo.seed}
              onChange={(event) =>
                setMonteCarlo({ seed: Number(event.target.value) || 1 })
              }
            />
          </Field>
        </div>
      </Card>

      <ConfirmDialog
        open={pendingTemplate !== null}
        title={t('Apply suggested package?')}
        body={
          <p>
            {t(
              'This replaces the current target weights, assumptions and risk profile with the selected reference package. Your objective and baseline stay unchanged.',
            )}
          </p>
        }
        confirmLabel={t('Apply package')}
        cancelLabel={t('Cancel')}
        danger={false}
        onClose={() => setPendingTemplate(null)}
        onConfirm={() => {
          if (pendingTemplate) onApplyTemplate(pendingTemplate)
          setPendingTemplate(null)
        }}
      />

      <div className="planner-sticky-actions">
        <Button icon="check" loading={busy} onClick={() => void submitSetup()}>
          {t('Save setup inputs')}
        </Button>
        <Button
          icon="chart"
          variant="soft"
          disabled={busy}
          onClick={() => void viewResults()}
        >
          {t('View results')}
        </Button>
        <span className="muted small">
          {t('Saved results are recalculated when setup inputs change.')}
        </span>
      </div>
    </div>
  )
}
