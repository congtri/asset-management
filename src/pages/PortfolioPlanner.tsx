import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { db } from '../db/db'
import {
  archivePortfolioPlan,
  createPortfolioPlan,
  createPortfolioScenario,
  deletePortfolioPlan,
  deletePortfolioScenario,
  duplicatePortfolioPlan,
  duplicatePortfolioScenario,
  investableGroupsOf,
  refreshPlanBaseline,
  savePortfolioScenario,
  updatePlanBaselineGroupPolicy,
  updatePortfolioPlan,
} from '../db/portfolioPlanner'
import {
  validateAllocation,
} from '../domain/portfolioAllocation'
import { calculateScenarioResult } from '../domain/portfolioSimulation'
import { portfolioTemplate, templateInputs } from '../domain/portfolioTemplates'
import type {
  AdvancedPlanningAssumptions,
  AssetGroup,
  PlanningBaselineAsset,
  PlanningObjective,
  PlanningRiskProfile,
  PlanningRiskProfileName,
  PortfolioScenario,
  PortfolioScenarioAssumptions,
  ScenarioStatus,
} from '../domain/types'
import { useI18n } from '../i18n'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Field,
  LinkButton,
  Modal,
  PageHeader,
} from '../components/ui'
import { PlanForm, type PlanFormValues } from '../components/portfolio-planner/PlanForm'
import { PlanList } from '../components/portfolio-planner/PlanList'
import { PlanSetup } from '../components/portfolio-planner/PlanSetup'
import { PortfolioBuilder } from '../components/portfolio-planner/PortfolioBuilder'
import { ActionPlanPanel } from '../components/portfolio-planner/ActionPlan'
import { ScenarioComparison } from '../components/portfolio-planner/ScenarioComparison'
import { AdvancedAnalytics } from '../components/portfolio-planner/AdvancedAnalytics'

type PlannerTab = 'setup' | 'allocation' | 'advanced' | 'actions' | 'compare'

const TABS: Array<{ id: PlannerTab; label: string }> = [
  { id: 'setup', label: 'Setup' },
  { id: 'allocation', label: 'Allocation' },
  { id: 'advanced', label: 'Advanced' },
  { id: 'actions', label: 'Action plan' },
  { id: 'compare', label: 'Compare' },
]

export function PortfolioPlannerPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const plans = useLiveQuery(() => db.portfolioPlans.toArray(), [], [])
  const baselines = useLiveQuery(() => db.portfolioBaselines.toArray(), [], [])
  const scenarios = useLiveQuery(() => db.portfolioScenarios.toArray(), [], [])
  const [tab, setTab] = useState<PlannerTab>('setup')
  const [createOpen, setCreateOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [scenarioDialog, setScenarioDialog] = useState<'create' | 'rename' | null>(null)
  const [scenarioName, setScenarioName] = useState('')
  const [pendingScenarioDelete, setPendingScenarioDelete] =
    useState<PortfolioScenario | null>(null)

  const selectedId = searchParams.get('plan')
  const plan = plans.find((entry) => entry.id === selectedId)
  const baseline = plan
    ? baselines.find((entry) => entry.id === plan.baselineId)
    : undefined
  const planScenarios = useMemo(
    () => (plan ? scenarios.filter((entry) => entry.planId === plan.id) : []),
    [plan, scenarios],
  )
  const activeScenario =
    planScenarios.find((entry) => entry.id === plan?.activeScenarioId) ??
    planScenarios[0]
  // A scenario keeps the baseline it was calculated with, even after the plan
  // baseline is refreshed. Fall back to the plan baseline when it is missing.
  const scenarioBaseline = activeScenario
    ? baselines.find((entry) => entry.id === activeScenario.baselineId) ?? baseline
    : baseline

  const openPlan = (id: string) => {
    setTab('setup')
    setSearchParams({ plan: id })
  }

  const closePlan = () => setSearchParams({})

  const handleCreate = async (values: PlanFormValues) => {
    setBusy(true)
    try {
      const bundle = await createPortfolioPlan({
        name: values.name,
        description: values.description,
        objective: {
          targetNav: values.targetNav,
          targetDate: values.targetDate,
          monthlyContribution: values.monthlyContribution,
        },
        templateId: values.templateId,
      })
      setCreateOpen(false)
      openPlan(bundle.plan.id)
    } finally {
      setBusy(false)
    }
  }

  const persistScenario = async (next: PortfolioScenario) => {
    const targetBaseline = baselines.find((entry) => entry.id === next.baselineId)
    if (!targetBaseline) {
      await savePortfolioScenario({ ...next, status: 'error', result: undefined })
      return
    }
    const calculation = calculateScenarioResult({
      baseline: targetBaseline,
      objective: next.objective,
      riskProfile: next.riskProfile,
      advanced: next.advanced,
      assumptions: {
        assetGroups: next.assumptions.assetGroups,
        correlations: next.assumptions.correlations,
        marketReturns: next.assumptions.marketReturns,
      },
      allocation: next.allocation,
    })
    const validation = validateAllocation(
      next.allocation,
      next.assumptions.assetGroups,
      next.riskProfile,
      { investableGroups: investableGroupsOf(targetBaseline) },
    )
    const optimizationStatus = next.optimization?.status
    const status: ScenarioStatus =
      optimizationStatus === 'infeasible'
        ? 'infeasible'
        : optimizationStatus === 'error'
          ? 'error'
          : validation.valid
            ? 'calculated'
            : 'draft'
    await savePortfolioScenario({
      ...next,
      result: calculation.result,
      status,
    })
  }

  const handleSaveInputs = async (
    objective: PlanningObjective,
    riskProfile: PlanningRiskProfile,
    assumptions: PortfolioScenarioAssumptions,
    details: { name: string; description: string },
    advanced: AdvancedPlanningAssumptions,
  ) => {
    if (!plan || !activeScenario) return
    if (!details.name) return
    setBusy(true)
    try {
      await updatePortfolioPlan(plan.id, {
        name: details.name,
        description: details.description,
        objective,
        riskProfile,
      })
      await persistScenario({
        ...activeScenario,
        objective,
        riskProfile,
        assumptions,
        advanced,
        status: 'draft',
        result: undefined,
      })
    } finally {
      setBusy(false)
    }
  }

  const handleApplyTemplate = async (id: PlanningRiskProfileName) => {
    if (!plan || !activeScenario) return
    const inputs = templateInputs(portfolioTemplate(id))
    setBusy(true)
    try {
      await updatePortfolioPlan(plan.id, { riskProfile: inputs.riskProfile })
      await persistScenario({
        ...activeScenario,
        riskProfile: inputs.riskProfile,
        assumptions: inputs.assumptions,
        allocation: inputs.allocation,
        advanced: activeScenario.advanced,
        status: 'draft',
        result: undefined,
      })
    } finally {
      setBusy(false)
    }
  }

  const handleBaselineGroupPolicy = async (
    group: AssetGroup,
    patch: Partial<Pick<PlanningBaselineAsset, 'investable' | 'liquidity' | 'exclusionNote'>>,
  ) => {
    if (!scenarioBaseline) return
    await updatePlanBaselineGroupPolicy(scenarioBaseline.id, group, patch)
  }

  const handleRefreshBaseline = async () => {
    if (!plan) return
    setBusy(true)
    try {
      const refreshed = await refreshPlanBaseline(plan.id)
      if (activeScenario) {
        // The refresh is an explicit action, so the active scenario adopts the
        // new baseline and its saved result is marked as a draft.
        await savePortfolioScenario({
          ...activeScenario,
          baselineId: refreshed.id,
          status: 'draft',
          result: undefined,
        })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleDuplicatePlan = async (id: string) => {
    setBusy(true)
    try {
      const bundle = await duplicatePortfolioPlan(id)
      openPlan(bundle.plan.id)
    } finally {
      setBusy(false)
    }
  }

  const handleArchivePlan = async (id: string, archived: boolean) => {
    await archivePortfolioPlan(id, archived)
  }

  const handleDeletePlan = async (id: string) => {
    await deletePortfolioPlan(id)
    if (selectedId === id) closePlan()
  }

  const handleScenarioSelect = async (scenarioId: string) => {
    const scenario = planScenarios.find((entry) => entry.id === scenarioId)
    if (scenario) {
      await savePortfolioScenario({ ...scenario, updatedAt: new Date().toISOString() })
    }
  }

  const submitScenarioDialog = async () => {
    if (!plan) return
    const name = scenarioName.trim()
    if (!name) return
    setBusy(true)
    try {
      if (scenarioDialog === 'create') {
        await createPortfolioScenario(plan.id, name)
      } else if (scenarioDialog === 'rename' && activeScenario) {
        await persistScenario({ ...activeScenario, name })
      }
      setScenarioDialog(null)
      setScenarioName('')
    } finally {
      setBusy(false)
    }
  }

  const handleDuplicateScenario = async () => {
    if (!activeScenario) return
    setBusy(true)
    try {
      const copy = await duplicatePortfolioScenario(activeScenario.id)
      await savePortfolioScenario(copy)
    } finally {
      setBusy(false)
    }
  }

  const handleDeleteScenario = async () => {
    if (!pendingScenarioDelete) return
    await deletePortfolioScenario(pendingScenarioDelete.id)
    setPendingScenarioDelete(null)
  }

  const headerActions = plan ? (
    <>
      <Button variant="ghost" onClick={closePlan}>
        {t('All plans')}
      </Button>
      <Button variant="soft" onClick={() => handleDuplicatePlan(plan.id)} loading={busy}>
        {t('Duplicate')}
      </Button>
      <Button variant="soft" onClick={handleRefreshBaseline} loading={busy}>
        {t('Refresh baseline')}
      </Button>
      <Button
        variant="ghost"
        onClick={() => handleArchivePlan(plan.id, plan.status !== 'archived')}
      >
        {plan.status === 'archived' ? t('Restore') : t('Archive')}
      </Button>
    </>
  ) : (
    <Button icon="plus" onClick={() => setCreateOpen(true)}>
      {t('New plan')}
    </Button>
  )

  return (
    <>
      <PageHeader
        title={t('Portfolio planner')}
        subtitle={t(
          'Plan how investable assets could reach a target net worth, with explicit assumptions and risks.',
        )}
        actions={
          <>
            <LinkButton
              to="/tools/portfolio-planner/guide"
              variant="ghost"
              size="sm"
              icon="info"
              className="guide-link"
            >
              {t('Guide')}
            </LinkButton>
            {headerActions}
          </>
        }
      />

      {!plan ? (
        <PlanList
          plans={plans}
          baselines={baselines}
          scenarios={scenarios}
          onCreate={() => setCreateOpen(true)}
          onOpen={openPlan}
          onDuplicate={handleDuplicatePlan}
          onArchive={handleArchivePlan}
          onDelete={handleDeletePlan}
        />
      ) : !scenarioBaseline ? (
        <Card>
          <p className="muted">{t('This plan baseline is missing. Refresh the baseline to continue.')}</p>
        </Card>
      ) : !activeScenario ? (
        <Card>
          <p className="muted">{t('This plan has no scenario yet. Create one to start planning.')}</p>
          <Button onClick={() => setScenarioDialog('create')}>{t('New scenario')}</Button>
        </Card>
      ) : (
        <div className="planner-stack">
          <Card className="planner-plan-header">
            <div className="planner-plan-header-top">
              <div>
                <h2 className="planner-plan-name">
                  {plan.name}
                  {plan.status === 'archived' ? (
                    <Badge tone="neutral">{t('Archived')}</Badge>
                  ) : null}
                </h2>
                {plan.description ? <p className="muted small">{plan.description}</p> : null}
              </div>
              <Badge
                tone={
                  activeScenario.status === 'calculated'
                    ? 'accent'
                    : activeScenario.status === 'infeasible'
                      ? 'gold'
                      : activeScenario.status === 'error'
                        ? 'danger'
                        : 'neutral'
                }
              >
                {activeScenario.status === 'calculated'
                  ? t('Calculated')
                  : activeScenario.status === 'infeasible'
                    ? t('Infeasible')
                    : activeScenario.status === 'error'
                      ? t('Error')
                      : t('Draft')}
              </Badge>
            </div>

            <div className="planner-scenario-bar">
              <Field label={t('Active scenario')} htmlFor="planner-active-scenario">
                <select
                  id="planner-active-scenario"
                  className="input"
                  value={activeScenario.id}
                  onChange={(event) => handleScenarioSelect(event.target.value)}
                >
                  {planScenarios.map((scenario) => (
                    <option key={scenario.id} value={scenario.id}>
                      {scenario.name}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="planner-card-actions">
                <Button size="sm" variant="soft" onClick={() => setScenarioDialog('create')}>
                  {t('New scenario')}
                </Button>
                <Button size="sm" variant="soft" onClick={handleDuplicateScenario} loading={busy}>
                  {t('Duplicate')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setScenarioName(activeScenario.name)
                    setScenarioDialog('rename')
                  }}
                >
                  {t('Rename')}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => setPendingScenarioDelete(activeScenario)}
                >
                  {t('Delete')}
                </Button>
              </div>
            </div>
          </Card>

          <nav className="planner-tabs" aria-label={t('Planner sections')}>
            {TABS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`planner-tab ${tab === entry.id ? 'is-active' : ''}`}
                aria-pressed={tab === entry.id}
                onClick={() => setTab(entry.id)}
              >
                {t(entry.label)}
              </button>
            ))}
          </nav>

          {tab === 'setup' ? (
            <PlanSetup
              plan={plan}
              baseline={scenarioBaseline}
              scenario={activeScenario}
              busy={busy}
              onSaveInputs={handleSaveInputs}
              onBaselineGroupPolicy={handleBaselineGroupPolicy}
              onRefreshBaseline={handleRefreshBaseline}
              onApplyTemplate={handleApplyTemplate}
              onViewResults={() => {
                if (plan) navigate(`/tools/portfolio-planner/simulation?plan=${plan.id}`)
              }}
            />
          ) : null}
          {tab === 'allocation' ? (
            <PortfolioBuilder
              baseline={scenarioBaseline}
              scenario={activeScenario}
              investableGroups={investableGroupsOf(scenarioBaseline)}
              busy={busy}
              onSave={persistScenario}
            />
          ) : null}
          {tab === 'advanced' ? (
            <AdvancedAnalytics
              baseline={scenarioBaseline}
              scenario={activeScenario}
              busy={busy}
              onSave={persistScenario}
            />
          ) : null}
          {tab === 'actions' ? (
            <ActionPlanPanel baseline={scenarioBaseline} scenario={activeScenario} />
          ) : null}
          {tab === 'compare' ? (
            <ScenarioComparison
              plan={plan}
              baselines={baselines}
              scenarios={planScenarios}
              activeScenarioId={activeScenario.id}
            />
          ) : null}
        </div>
      )}

      <PlanForm
        open={createOpen}
        busy={busy}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreate}
      />

      <Modal
        open={scenarioDialog !== null}
        title={scenarioDialog === 'rename' ? t('Rename scenario') : t('New scenario')}
        onClose={() => setScenarioDialog(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setScenarioDialog(null)}>
              {t('Cancel')}
            </Button>
            <Button onClick={submitScenarioDialog} loading={busy}>
              {scenarioDialog === 'rename' ? t('Rename') : t('Create scenario')}
            </Button>
          </>
        }
      >
        <Field label={t('Scenario name')} htmlFor="planner-scenario-name">
          <input
            id="planner-scenario-name"
            className="input"
            value={scenarioName}
            onChange={(event) => setScenarioName(event.target.value)}
          />
        </Field>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingScenarioDelete)}
        title={t('Delete scenario?')}
        body={
          <p>
            {t(
              'This deletes only this saved scenario. Other scenarios and your Asset Ledger records are not changed.',
            )}
          </p>
        }
        confirmLabel={t('Delete scenario')}
        cancelLabel={t('Cancel')}
        danger
        onClose={() => setPendingScenarioDelete(null)}
        onConfirm={handleDeleteScenario}
      />
    </>
  )
}
