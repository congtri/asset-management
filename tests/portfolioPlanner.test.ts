import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import {
  AssetLedgerDB,
  collectBackupData,
  dataCounts,
  deleteAllData,
  isDatabaseEmpty,
  replaceAllData,
} from '../src/db/db'
import {
  createPortfolioPlan,
  createPortfolioScenario,
  deletePortfolioPlan,
  duplicatePortfolioPlan,
  refreshPlanBaseline,
  savePortfolioScenario,
  updatePlanBaselinePolicy,
} from '../src/db/portfolioPlanner'
import { validateBackupData } from '../src/domain/backup'
import type { Asset, Liability } from '../src/domain/types'

const databases: AssetLedgerDB[] = []

function makeDatabase(): AssetLedgerDB {
  const database = new AssetLedgerDB(`test-${crypto.randomUUID()}`)
  databases.push(database)
  return database
}

const now = '2026-01-01T00:00:00.000Z'

function asset(overrides: Partial<Asset> = {}): Asset {
  return {
    id: crypto.randomUUID(),
    name: 'Cash',
    group: 'cash',
    value: 100_000_000,
    archived: false,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function liability(amount = 50_000_000): Liability {
  return {
    id: crypto.randomUUID(),
    name: 'Loan',
    term: 'longTerm',
    amount,
    createdAt: now,
    updatedAt: now,
  }
}

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.delete()))
})

describe('plan lifecycle', () => {
  it('captures a detailed baseline and a default scenario', async () => {
    const database = makeDatabase()
    await database.assets.bulkPut([
      asset({ group: 'cash', value: 100_000_000 }),
      asset({ group: 'realEstate', value: 1_000_000_000 }),
      asset({ group: 'cash', value: 9, archived: true }),
    ])
    await database.liabilities.put(liability())

    const bundle = await createPortfolioPlan(
      {
        name: 'Retirement',
        objective: { targetNav: 2_000_000_000, targetDate: '2036-01-01' },
      },
      database,
    )

    expect(bundle.plan.baselineId).toBe(bundle.baseline.id)
    expect(bundle.plan.activeScenarioId).toBe(bundle.scenario.id)
    expect(bundle.baseline.assets).toHaveLength(2)
    expect(bundle.baseline.totals.totalAssets).toBe(1_100_000_000)
    expect(bundle.baseline.totals.totalLiabilities).toBe(50_000_000)
    expect(bundle.baseline.totals.investableAssetValue).toBe(100_000_000)
    expect(bundle.scenario.objective.targetNav).toBe(2_000_000_000)
    const cash = bundle.baseline.assets.find((entry) => entry.group === 'cash')
    const property = bundle.baseline.assets.find((entry) => entry.group === 'realEstate')
    expect(cash?.investable).toBe(true)
    expect(cash?.liquidity).toBe('high')
    expect(property?.investable).toBe(false)
    expect(property?.liquidity).toBe('low')
  })

  it('applies a Vietnam-market template when creating a plan', async () => {
    const database = makeDatabase()
    await database.assets.put(asset({ group: 'stocks', value: 100_000_000 }))
    const bundle = await createPortfolioPlan(
      { name: 'Template plan', templateId: 'aggressive' },
      database,
    )

    expect(bundle.plan.riskProfile.profile).toBe('aggressive')
    expect(bundle.scenario.riskProfile.profile).toBe('aggressive')
    expect(bundle.scenario.allocation).toEqual({
      cash: 0.05,
      savings: 0.1,
      stocks: 0.5,
      gold: 0.2,
      other: 0.15,
    })
    expect(bundle.scenario.assumptions.correlations).toHaveLength(15)
    const stocks = bundle.scenario.assumptions.assetGroups.find(
      (entry) => entry.group === 'stocks',
    )
    expect(stocks?.expectedAnnualReturn).toBe(0.11)
    expect(stocks?.annualVolatility).toBe(0.22)
  })

  it('recomputes baseline totals when investability changes', async () => {
    const database = makeDatabase()
    await database.assets.put(asset({ group: 'cash', value: 100_000_000 }))
    const bundle = await createPortfolioPlan({ name: 'Plan' }, database)

    const updated = await updatePlanBaselinePolicy(
      bundle.baseline.id,
      bundle.baseline.assets[0].assetId,
      { investable: false },
      database,
    )
    expect(updated.totals.investableAssetValue).toBe(0)
    expect(updated.totals.nonInvestableAssetValue).toBe(100_000_000)
    expect((await database.portfolioBaselines.get(bundle.baseline.id))?.totals.investableAssetValue).toBe(0)
  })

  it('duplicates a plan with independent ids', async () => {
    const database = makeDatabase()
    await database.assets.put(asset())
    const bundle = await createPortfolioPlan({ name: 'Original' }, database)
    const copy = await duplicatePortfolioPlan(bundle.plan.id, database)

    expect(copy.plan.id).not.toBe(bundle.plan.id)
    expect(copy.baseline.id).not.toBe(bundle.baseline.id)
    expect(copy.scenario.id).not.toBe(bundle.scenario.id)
    expect(copy.baseline.planId).toBe(copy.plan.id)
    expect(copy.scenario.planId).toBe(copy.plan.id)
    expect(copy.scenario.baselineId).toBe(copy.baseline.id)
    expect(copy.plan.name).toBe('Original copy')
    expect(await database.portfolioPlans.count()).toBe(2)
  })

  it('deletes only planner records and keeps assets and liabilities', async () => {
    const database = makeDatabase()
    await database.assets.put(asset())
    await database.liabilities.put(liability())
    const bundle = await createPortfolioPlan({ name: 'Delete me' }, database)

    await deletePortfolioPlan(bundle.plan.id, database)

    expect(await database.portfolioPlans.count()).toBe(0)
    expect(await database.portfolioBaselines.count()).toBe(0)
    expect(await database.portfolioScenarios.count()).toBe(0)
    expect(await database.assets.count()).toBe(1)
    expect(await database.liabilities.count()).toBe(1)
  })

  it('refreshes the baseline without rewriting existing scenarios', async () => {
    const database = makeDatabase()
    await database.assets.put(asset({ value: 100 }))
    const bundle = await createPortfolioPlan({ name: 'Refresh' }, database)
    await database.assets.put(asset({ value: 200 }))

    const refreshed = await refreshPlanBaseline(bundle.plan.id, database)
    const plan = await database.portfolioPlans.get(bundle.plan.id)
    const scenario = await database.portfolioScenarios.get(bundle.scenario.id)

    expect(refreshed.id).not.toBe(bundle.baseline.id)
    expect(refreshed.totals.totalAssets).toBe(300)
    expect(plan?.baselineId).toBe(refreshed.id)
    expect(scenario?.baselineId).toBe(bundle.baseline.id)
    expect(await database.portfolioBaselines.count()).toBe(2)
  })

  it('saves scenarios and keeps one active scenario', async () => {
    const database = makeDatabase()
    await database.assets.put(asset())
    const bundle = await createPortfolioPlan({ name: 'Scenarios' }, database)
    const second = await createPortfolioScenario(bundle.plan.id, 'Aggressive', database)

    await savePortfolioScenario(
      { ...second, allocation: { cash: 1 }, name: 'Aggressive' },
      database,
    )

    const plan = await database.portfolioPlans.get(bundle.plan.id)
    const stored = await database.portfolioScenarios.get(second.id)
    expect(plan?.activeScenarioId).toBe(second.id)
    expect(stored?.allocation).toEqual({ cash: 1 })
    expect(stored?.name).toBe('Aggressive')
  })
})

describe('planner persistence and backups', () => {
  it('counts planner records and treats them as user data', async () => {
    const database = makeDatabase()
    await database.assets.put(asset())
    await createPortfolioPlan({ name: 'Backed up' }, database)

    const counts = await dataCounts(database)
    expect(counts.portfolioPlans).toBe(1)
    expect(counts.portfolioBaselines).toBe(1)
    expect(counts.portfolioScenarios).toBe(1)
    expect(await isDatabaseEmpty(database)).toBe(false)
  })

  it('treats a database with only planner records as non-empty', async () => {
    const database = makeDatabase()
    await database.assets.put(asset())
    await createPortfolioPlan({ name: 'Only planner' }, database)
    await database.assets.clear()

    expect(await isDatabaseEmpty(database)).toBe(false)
  })

  it('collects, restores and clears planner records', async () => {
    const database = makeDatabase()
    await database.assets.put(asset())
    await createPortfolioPlan({ name: 'Collected' }, database)
    const collected = await collectBackupData(database)
    expect(collected.portfolioPlans).toHaveLength(1)
    expect(collected.portfolioBaselines).toHaveLength(1)
    expect(collected.portfolioScenarios).toHaveLength(1)

    await deleteAllData(database)
    expect(await database.portfolioPlans.count()).toBe(0)
    expect(await database.portfolioBaselines.count()).toBe(0)
    expect(await database.portfolioScenarios.count()).toBe(0)

    await replaceAllData(collected, database)
    expect(await database.portfolioPlans.count()).toBe(1)
    expect(await database.portfolioBaselines.count()).toBe(1)
    expect(await database.portfolioScenarios.count()).toBe(1)
  })

  it('validates planner records during backup import', async () => {
    const database = makeDatabase()
    await database.assets.put(asset())
    await createPortfolioPlan({ name: 'Valid' }, database)
    const collected = await collectBackupData(database)

    const parsed = validateBackupData(JSON.parse(JSON.stringify(collected)))
    expect(parsed.portfolioPlans).toHaveLength(1)

    const broken = JSON.parse(JSON.stringify(collected))
    broken.portfolioPlans[0].status = 'deleted'
    expect(() => validateBackupData(broken)).toThrow()
  })

  it('accepts older backups without planner arrays', async () => {
    const parsed = validateBackupData({
      assets: [],
      activities: [],
      snapshots: [],
      quotes: [],
      preferences: {},
    })
    expect(parsed.portfolioPlans).toEqual([])
    expect(parsed.portfolioBaselines).toEqual([])
    expect(parsed.portfolioScenarios).toEqual([])
  })
})

describe('Dexie v3 to v4 migration', () => {
  it('adds planner stores without discarding existing data', async () => {
    const name = `test-${crypto.randomUUID()}`
    const legacy = new Dexie(name)
    legacy.version(3).stores({
      assets: 'id, group, archived, updatedAt, symbol',
      liabilities: 'id, term, updatedAt',
      activities: 'id, date, type, assetId',
      snapshots: 'id, period, origin, createdAt',
      quotes: 'id, kind, symbol, fetchedAt',
      tradeFills: 'id, assetId, symbol, date, side, createdAt',
      settings: 'id',
      handles: 'id',
    })
    await legacy.open()
    await legacy.table('assets').put(asset({ id: 'existing' }))
    legacy.close()

    const upgraded = new AssetLedgerDB(name)
    databases.push(upgraded)
    await upgraded.open()
    expect(await upgraded.assets.get('existing')).toBeTruthy()
    expect(await upgraded.portfolioPlans.count()).toBe(0)
    expect(await upgraded.portfolioBaselines.count()).toBe(0)
    expect(await upgraded.portfolioScenarios.count()).toBe(0)
  })
})
