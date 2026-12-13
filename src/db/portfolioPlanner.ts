import type {
  AdvancedPlanningAssumptions,
  AssetGroup,
  AssetGroupAssumption,
  PlanningBaselineAsset,
  PlanningObjective,
  PlanningRiskProfile,
  PlanningRiskProfileName,
  PortfolioBaseline,
  PortfolioPlan,
  PortfolioScenario,
} from '../domain/types'
import {
  buildPortfolioBaseline,
  defaultAdvancedAssumptions,
  defaultGroupAssumptions,
  defaultObjective,
  defaultRiskProfile,
  updateBaselinePolicy as applyBaselinePolicy,
  updateBaselineGroupPolicy as applyBaselineGroupPolicy,
} from '../domain/portfolioPlanning'
import { portfolioTemplate, templateInputs } from '../domain/portfolioTemplates'
import { db, type AssetLedgerDB } from './db'

export interface CreatePortfolioPlanInput {
  name: string
  description?: string
  objective?: Partial<PlanningObjective>
  riskProfile?: Partial<PlanningRiskProfile>
  templateId?: PlanningRiskProfileName | null
}

export interface PlanBundle {
  plan: PortfolioPlan
  baseline: PortfolioBaseline
  scenario: PortfolioScenario
}

export function emptyMarketReturns() {
  return { bull: {}, base: {}, bear: {} }
}

export function cloneAdvancedAssumptions(
  advanced?: AdvancedPlanningAssumptions,
): AdvancedPlanningAssumptions | undefined {
  if (!advanced) return undefined
  return {
    ...advanced,
    nonInvestableGrowth: { ...advanced.nonInvestableGrowth },
    liability: { ...advanced.liability },
    monteCarlo: { ...advanced.monteCarlo },
    historicalReturns: advanced.historicalReturns.map((row) => ({
      ...row,
      returns: { ...row.returns },
    })),
  }
}

export function createDefaultScenario(input: {
  planId: string
  baselineId: string
  objective: PlanningObjective
  riskProfile: PlanningRiskProfile
  name: string
  assetGroups?: AssetGroupAssumption[]
}): PortfolioScenario {
  const now = new Date().toISOString()
  return {
    id: crypto.randomUUID(),
    planId: input.planId,
    name: input.name,
    mode: 'manual',
    status: 'draft',
    baselineId: input.baselineId,
    objective: { ...input.objective },
    riskProfile: { ...input.riskProfile },
    assumptions: {
      assetGroups: input.assetGroups ?? defaultGroupAssumptions(),
      correlations: [],
      marketReturns: emptyMarketReturns(),
    },
    advanced: defaultAdvancedAssumptions(),
    allocation: {},
    createdAt: now,
    updatedAt: now,
  }
}

export async function capturePlanBaseline(
  planId: string,
  database: AssetLedgerDB = db,
): Promise<PortfolioBaseline> {
  const [assets, liabilities] = await Promise.all([
    database.assets.toArray(),
    database.liabilities.toArray(),
  ])
  return buildPortfolioBaseline({ planId, assets, liabilities })
}

export async function createPortfolioPlan(
  input: CreatePortfolioPlanInput,
  database: AssetLedgerDB = db,
): Promise<PlanBundle> {
  const name = input.name.trim()
  if (!name) throw new Error('A plan name is required.')

  return database.transaction(
    'rw',
    [
      database.assets,
      database.liabilities,
      database.portfolioPlans,
      database.portfolioBaselines,
      database.portfolioScenarios,
    ],
    async () => {
      const planId = crypto.randomUUID()
      const baseline = await capturePlanBaseline(planId, database)
      const objective = { ...defaultObjective(), ...input.objective }
      const template = input.templateId ? templateInputs(portfolioTemplate(input.templateId)) : null
      const riskProfile = template
        ? template.riskProfile
        : { ...defaultRiskProfile(), ...input.riskProfile }
      const now = new Date().toISOString()
      const scenario = createDefaultScenario({
        planId,
        baselineId: baseline.id,
        objective,
        riskProfile,
        name: 'Cơ sở',
        ...(template ? { assetGroups: template.assumptions.assetGroups } : {}),
      })
      if (template) {
        scenario.assumptions = template.assumptions
        scenario.allocation = template.allocation
      }
      const plan: PortfolioPlan = {
        id: planId,
        name,
        ...(input.description?.trim() ? { description: input.description.trim() } : {}),
        status: 'active',
        baseCurrency: 'VND',
        objective,
        riskProfile,
        baselineId: baseline.id,
        activeScenarioId: scenario.id,
        createdAt: now,
        updatedAt: now,
      }
      await database.portfolioBaselines.put(baseline)
      await database.portfolioScenarios.put(scenario)
      await database.portfolioPlans.put(plan)
      return { plan, baseline, scenario }
    },
  )
}

export async function updatePortfolioPlan(
  id: string,
  patch: Partial<
    Pick<PortfolioPlan, 'name' | 'description' | 'status' | 'objective' | 'riskProfile'>
  >,
  database: AssetLedgerDB = db,
): Promise<PortfolioPlan> {
  const current = await database.portfolioPlans.get(id)
  if (!current) throw new Error('Plan not found.')
  const next: PortfolioPlan = {
    ...current,
    ...patch,
    name: patch.name?.trim() || current.name,
    ...(patch.description === undefined
      ? {}
      : patch.description.trim()
        ? { description: patch.description.trim() }
        : { description: undefined }),
    id: current.id,
    updatedAt: new Date().toISOString(),
  }
  if (!next.name) throw new Error('A plan name is required.')
  await database.portfolioPlans.put(next)
  return next
}

export async function archivePortfolioPlan(
  id: string,
  archived: boolean,
  database: AssetLedgerDB = db,
): Promise<void> {
  await updatePortfolioPlan(id, { status: archived ? 'archived' : 'active' }, database)
}

export async function deletePortfolioPlan(
  id: string,
  database: AssetLedgerDB = db,
): Promise<void> {
  await database.transaction(
    'rw',
    [database.portfolioPlans, database.portfolioBaselines, database.portfolioScenarios],
    async () => {
      await database.portfolioScenarios.where('planId').equals(id).delete()
      await database.portfolioBaselines.where('planId').equals(id).delete()
      await database.portfolioPlans.delete(id)
    },
  )
}

export async function refreshPlanBaseline(
  planId: string,
  database: AssetLedgerDB = db,
): Promise<PortfolioBaseline> {
  return database.transaction(
    'rw',
    [
      database.assets,
      database.liabilities,
      database.portfolioPlans,
      database.portfolioBaselines,
    ],
    async () => {
      const plan = await database.portfolioPlans.get(planId)
      if (!plan) throw new Error('Plan not found.')
      const baseline = await capturePlanBaseline(planId, database)
      await database.portfolioBaselines.put(baseline)
      await database.portfolioPlans.put({
        ...plan,
        baselineId: baseline.id,
        updatedAt: new Date().toISOString(),
      })
      return baseline
    },
  )
}

export async function updatePlanBaselinePolicy(
  baselineId: string,
  assetId: string,
  patch: Partial<
    Pick<PlanningBaselineAsset, 'investable' | 'liquidity' | 'exclusionNote'>
  >,
  database: AssetLedgerDB = db,
): Promise<PortfolioBaseline> {
  const baseline = await database.portfolioBaselines.get(baselineId)
  if (!baseline) throw new Error('Baseline not found.')
  const next = applyBaselinePolicy(baseline, assetId, patch)
  await database.portfolioBaselines.put(next)
  return next
}

export async function updatePlanBaselineGroupPolicy(
  baselineId: string,
  group: AssetGroup,
  patch: Partial<
    Pick<PlanningBaselineAsset, 'investable' | 'liquidity' | 'exclusionNote'>
  >,
  database: AssetLedgerDB = db,
): Promise<PortfolioBaseline> {
  const baseline = await database.portfolioBaselines.get(baselineId)
  if (!baseline) throw new Error('Baseline not found.')
  const next = applyBaselineGroupPolicy(baseline, group, patch)
  await database.portfolioBaselines.put(next)
  return next
}

export async function duplicatePortfolioPlan(
  id: string,
  database: AssetLedgerDB = db,
): Promise<PlanBundle> {
  return database.transaction(
    'rw',
    [database.portfolioPlans, database.portfolioBaselines, database.portfolioScenarios],
    async () => {
      const plan = await database.portfolioPlans.get(id)
      if (!plan) throw new Error('Plan not found.')
      const baselines = await database.portfolioBaselines
        .where('planId')
        .equals(id)
        .toArray()
      const scenarios = await database.portfolioScenarios
        .where('planId')
        .equals(id)
        .toArray()
      const now = new Date().toISOString()
      const nextPlanId = crypto.randomUUID()
      const baselineMap = new Map<string, string>()
      const newBaselines = baselines.map((baseline) => {
        const nextId = crypto.randomUUID()
        baselineMap.set(baseline.id, nextId)
        return {
          ...baseline,
          id: nextId,
          planId: nextPlanId,
          assets: baseline.assets.map((asset) => ({ ...asset })),
          liabilities: baseline.liabilities.map((liability) => ({ ...liability })),
          totals: { ...baseline.totals },
        }
      })
      const scenarioMap = new Map<string, string>()
      const newScenarios = scenarios.map((scenario) => {
        const nextId = crypto.randomUUID()
        scenarioMap.set(scenario.id, nextId)
        return {
          ...scenario,
          id: nextId,
          planId: nextPlanId,
          baselineId: baselineMap.get(scenario.baselineId) ?? scenario.baselineId,
          name: scenario.name,
          objective: { ...scenario.objective },
          riskProfile: { ...scenario.riskProfile },
          assumptions: {
            assetGroups: scenario.assumptions.assetGroups.map((entry) => ({ ...entry })),
            correlations: scenario.assumptions.correlations.map((entry) => ({ ...entry })),
            marketReturns: {
              bull: { ...scenario.assumptions.marketReturns.bull },
              base: { ...scenario.assumptions.marketReturns.base },
              bear: { ...scenario.assumptions.marketReturns.bear },
            },
          },
          advanced: cloneAdvancedAssumptions(scenario.advanced),
          allocation: { ...scenario.allocation },
          createdAt: now,
          updatedAt: now,
        }
      })
      const nextPlan: PortfolioPlan = {
        ...plan,
        id: nextPlanId,
        name: `${plan.name} copy`,
        baselineId: baselineMap.get(plan.baselineId) ?? plan.baselineId,
        activeScenarioId: plan.activeScenarioId
          ? scenarioMap.get(plan.activeScenarioId)
          : undefined,
        createdAt: now,
        updatedAt: now,
      }
      await database.portfolioBaselines.bulkPut(newBaselines)
      await database.portfolioScenarios.bulkPut(newScenarios)
      await database.portfolioPlans.put(nextPlan)
      const baseline =
        newBaselines.find((entry) => entry.id === nextPlan.baselineId) ??
        newBaselines[0]
      const scenario =
        newScenarios.find((entry) => entry.id === nextPlan.activeScenarioId) ??
        newScenarios[0]
      if (!baseline || !scenario) throw new Error('Plan copy failed.')
      return { plan: nextPlan, baseline, scenario }
    },
  )
}

export async function setActivePortfolioScenario(
  planId: string,
  scenarioId: string | undefined,
  database: AssetLedgerDB = db,
): Promise<void> {
  const plan = await database.portfolioPlans.get(planId)
  if (!plan) throw new Error('Plan not found.')
  await database.portfolioPlans.put({
    ...plan,
    ...(scenarioId ? { activeScenarioId: scenarioId } : {}),
    updatedAt: new Date().toISOString(),
  })
}

export async function savePortfolioScenario(
  scenario: PortfolioScenario,
  database: AssetLedgerDB = db,
): Promise<PortfolioScenario> {
  const next: PortfolioScenario = {
    ...scenario,
    updatedAt: new Date().toISOString(),
  }
  await database.portfolioScenarios.put(next)
  await setActivePortfolioScenario(next.planId, next.id, database)
  return next
}

export async function duplicatePortfolioScenario(
  id: string,
  database: AssetLedgerDB = db,
): Promise<PortfolioScenario> {
  const scenario = await database.portfolioScenarios.get(id)
  if (!scenario) throw new Error('Scenario not found.')
  const now = new Date().toISOString()
  const next: PortfolioScenario = {
    ...scenario,
    id: crypto.randomUUID(),
    name: `${scenario.name} copy`,
    assumptions: {
      assetGroups: scenario.assumptions.assetGroups.map((entry) => ({ ...entry })),
      correlations: scenario.assumptions.correlations.map((entry) => ({ ...entry })),
      marketReturns: {
        bull: { ...scenario.assumptions.marketReturns.bull },
        base: { ...scenario.assumptions.marketReturns.base },
        bear: { ...scenario.assumptions.marketReturns.bear },
      },
    },
    advanced: cloneAdvancedAssumptions(scenario.advanced),
    allocation: { ...scenario.allocation },
    objective: { ...scenario.objective },
    riskProfile: { ...scenario.riskProfile },
    createdAt: now,
    updatedAt: now,
  }
  await database.portfolioScenarios.put(next)
  return next
}

export async function deletePortfolioScenario(
  scenarioId: string,
  database: AssetLedgerDB = db,
): Promise<void> {
  await database.transaction(
    'rw',
    [database.portfolioPlans, database.portfolioScenarios],
    async () => {
      const scenario = await database.portfolioScenarios.get(scenarioId)
      if (!scenario) return
      await database.portfolioScenarios.delete(scenarioId)
      const plan = await database.portfolioPlans.get(scenario.planId)
      if (!plan || plan.activeScenarioId !== scenarioId) return
      const remaining = await database.portfolioScenarios
        .where('planId')
        .equals(scenario.planId)
        .toArray()
      const next = remaining.sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
      await database.portfolioPlans.put({
        ...plan,
        ...(next ? { activeScenarioId: next.id } : { activeScenarioId: undefined }),
        updatedAt: new Date().toISOString(),
      })
    },
  )
}

export async function createPortfolioScenario(
  planId: string,
  name: string,
  database: AssetLedgerDB = db,
): Promise<PortfolioScenario> {
  return database.transaction(
    'rw',
    [database.portfolioPlans, database.portfolioScenarios],
    async () => {
      const plan = await database.portfolioPlans.get(planId)
      if (!plan) throw new Error('Plan not found.')
      const scenario = createDefaultScenario({
        planId,
        baselineId: plan.baselineId,
        objective: plan.objective,
        riskProfile: plan.riskProfile,
        name: name.trim() || 'Scenario',
      })
      await database.portfolioScenarios.put(scenario)
      await database.portfolioPlans.put({
        ...plan,
        activeScenarioId: scenario.id,
        updatedAt: new Date().toISOString(),
      })
      return scenario
    },
  )
}

export function investableGroupsOf(baseline: PortfolioBaseline): Set<AssetGroup> {
  const groups = new Set<AssetGroup>()
  for (const asset of baseline.assets) {
    if (asset.investable && asset.value > 0) groups.add(asset.group)
  }
  return groups
}
