import { db, type AssetLedgerDB } from './db'
import {
  PLANNER_CONFIG_ID,
  type PlannerConfig,
  type PlannerConfigRecord,
} from '../domain/types'

export function toPlannerConfig(record: PlannerConfigRecord): PlannerConfig {
  const { id, ...config } = record
  void id
  return config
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
