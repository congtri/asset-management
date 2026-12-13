import { db, type AssetLedgerDB } from './db'
import {
  PLANNER_CONFIG_ID,
  type PlannerConfig,
  type PlannerConfigRecord,
} from '../domain/types'
import { normalizeAllocation, scenarioReturns } from '../domain/planner'

export function toPlannerConfig(record: PlannerConfigRecord): PlannerConfig {
  const { id, ...config } = record
  void id
  // Advanced per-group editing was removed, so a legacy custom scenario falls
  // back to the coherent base preset instead of keeping hidden assumptions.
  const custom = config.scenario === 'custom'
  return {
    ...config,
    scenario: custom ? 'base' : config.scenario,
    allocation: normalizeAllocation(config.allocation),
    returns: custom ? scenarioReturns('base') : config.returns,
    desiredReturn:
      typeof config.desiredReturn === 'number' && Number.isFinite(config.desiredReturn)
        ? config.desiredReturn
        : null,
  }
}

export async function loadPlannerConfig(
  database: AssetLedgerDB = db,
): Promise<PlannerConfig | null> {
  const record = await database.plannerConfig.get(PLANNER_CONFIG_ID)
  return record ? toPlannerConfig(record) : null
}

export async function savePlannerConfig(
  config: PlannerConfig,
  database: AssetLedgerDB = db,
): Promise<void> {
  await database.plannerConfig.put({ id: PLANNER_CONFIG_ID, ...config })
}
