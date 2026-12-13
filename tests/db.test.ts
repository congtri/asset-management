import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import {
  AssetLedgerDB,
  BACKUP_FOLDER_ID,
  SETTINGS_ID,
  clearBackupHandle,
  collectBackupData,
  dataCounts,
  deleteAllData,
  ensureSettings,
  isDatabaseEmpty,
  loadBackupHandle,
  replaceAllData,
  saveBackupHandle,
  updateSettings,
} from '../src/db/db'
import type {
  Asset,
  BackupData,
  Liability,
  PlannerConfig,
  Quote,
  StockTradeFill,
} from '../src/domain/types'
import { MockDirectory } from './helpers/mockFolder'

const databases: AssetLedgerDB[] = []

function makeDatabase(): AssetLedgerDB {
  const database = new AssetLedgerDB(`test-${crypto.randomUUID()}`)
  databases.push(database)
  return database
}

const asset = (overrides: Partial<Asset> = {}): Asset => ({
  id: crypto.randomUUID(),
  name: 'Cash',
  group: 'cash',
  value: 1_000,
  archived: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const liability = (overrides: Partial<Liability> = {}): Liability => ({
  id: crypto.randomUUID(),
  name: 'Mortgage',
  term: 'longTerm',
  amount: 5_000,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const quote: Quote = {
  id: 'stock:FPT',
  kind: 'stock',
  symbol: 'FPT',
  market: 100_000,
  buyBack: 100_000,
  currency: 'VND',
  source: 'dummy',
  fetchedAt: '2026-01-01T00:00:00.000Z',
}

const fill: StockTradeFill = {
  id: 'fill-1',
  assetId: 'stock-1',
  symbol: 'FPT',
  date: '2026-01-02',
  side: 'buy',
  quantity: 10,
  price: 100_000,
  grossAmount: 1_000_000,
  fees: 0,
  taxes: 0,
  positionQuantityAfter: 10,
  positionCostAfter: 1_000_000,
  createdAt: '2026-01-02T00:00:00.000Z',
}

const plannerConfig: PlannerConfig = {
  version: 1,
  targetNav: 5_000_000_000,
  targetMode: 'real',
  years: 5,
  inflationRate: 0.05,
  monthlyContribution: 0,
  scenario: 'base',
  allocation: {
    gold: 0.1,
    cash: 0.2,
    savings: 0.2,
    stocks: 0.3,
    realEstate: 0.1,
    other: 0.1,
  },
  desiredReturn: null,
  returns: {
    gold: 0.06,
    cash: 0,
    savings: 0.06,
    stocks: 0.09,
    realEstate: 0.07,
    other: 0.05,
  },
  volatility: {
    gold: 0.18,
    cash: 0,
    savings: 0,
    stocks: 0.25,
    realEstate: 0.1,
    other: 0.06,
  },
  correlation: 0.5,
  updatedAt: '2026-01-01T00:00:00.000Z',
}

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.delete()))
})

describe('settings', () => {
  it('creates default settings once', async () => {
    const database = makeDatabase()
    const settings = await ensureSettings(database)
    expect(settings.id).toBe(SETTINGS_ID)
    expect(settings.goldBasis).toBe('buyBack')
    expect(settings.themeMode).toBe('system')
    expect(settings.onboardingComplete).toBe(false)
    expect(settings.encryption).toBeNull()

    const again = await ensureSettings(database)
    expect(again.createdAt).toBe(settings.createdAt)
    expect(await database.settings.count()).toBe(1)
  })

  it('adds the system theme to settings created before theme support', async () => {
    const database = makeDatabase()
    const settings = await ensureSettings(database)
    Reflect.deleteProperty(settings, 'themeMode')
    await database.settings.put(settings)

    const migrated = await ensureSettings(database)

    expect(migrated.themeMode).toBe('system')
    expect((await database.settings.get(SETTINGS_ID))?.themeMode).toBe('system')
  })

  it('merges patches and keeps the id', async () => {
    const database = makeDatabase()
    await ensureSettings(database)
    const updated = await updateSettings(
      { onboardingComplete: true, goldBasis: 'market', themeMode: 'dark' },
      database,
    )
    expect(updated.id).toBe(SETTINGS_ID)
    expect(updated.onboardingComplete).toBe(true)
    expect(updated.goldBasis).toBe('market')
    expect(updated.themeMode).toBe('dark')
    expect(updated.createdAt).toBeTruthy()
    expect(updated.updatedAt).toBeTruthy()
  })

  it('creates settings when patching an empty database', async () => {
    const database = makeDatabase()
    const updated = await updateSettings({ lastBackupAt: '2026-01-01T00:00:00.000Z' }, database)
    expect(updated.lastBackupAt).toBe('2026-01-01T00:00:00.000Z')
    expect(await database.settings.count()).toBe(1)
  })
})

describe('database migration', () => {
  it('adds the liabilities store without discarding existing data', async () => {
    const name = `test-${crypto.randomUUID()}`
    const legacy = new Dexie(name)
    legacy.version(1).stores({
      assets: 'id, group, archived, updatedAt',
      activities: 'id, date, type, assetId',
      snapshots: 'id, period, origin, createdAt',
      quotes: 'id, kind, symbol, fetchedAt',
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
    expect(await upgraded.liabilities.count()).toBe(0)
  })

  it('adds the trade journal store and symbol index to existing databases', async () => {
    const name = `test-${crypto.randomUUID()}`
    const legacy = new Dexie(name)
    legacy.version(2).stores({
      assets: 'id, group, archived, updatedAt',
      liabilities: 'id, term, updatedAt',
      activities: 'id, date, type, assetId',
      snapshots: 'id, period, origin, createdAt',
      quotes: 'id, kind, symbol, fetchedAt',
      settings: 'id',
      handles: 'id',
    })
    await legacy.open()
    await legacy.table('assets').put(asset({ id: 'existing', symbol: 'FPT' }))
    legacy.close()

    const upgraded = new AssetLedgerDB(name)
    databases.push(upgraded)
    await upgraded.open()
    expect(await upgraded.assets.get('existing')).toBeTruthy()
    expect(await upgraded.tradeFills.count()).toBe(0)
    expect(await upgraded.assets.where('symbol').equals('FPT').count()).toBe(1)
  })

  it('removes the retired portfolio planner stores and keeps core data', async () => {
    const name = `test-${crypto.randomUUID()}`
    const legacy = new Dexie(name)
    legacy.version(4).stores({
      assets: 'id, group, archived, updatedAt, symbol',
      liabilities: 'id, term, updatedAt',
      activities: 'id, date, type, assetId',
      snapshots: 'id, period, origin, createdAt',
      quotes: 'id, kind, symbol, fetchedAt',
      tradeFills: 'id, assetId, symbol, date, side, createdAt',
      settings: 'id',
      handles: 'id',
      portfolioPlans: 'id, status, updatedAt',
      portfolioBaselines: 'id, planId, capturedAt',
      portfolioScenarios: 'id, planId, updatedAt',
    })
    await legacy.open()
    await legacy.table('assets').put(asset({ id: 'existing' }))
    await legacy.table('portfolioPlans').put({ id: 'plan-1', name: 'Retired plan' })
    legacy.close()

    const upgraded = new AssetLedgerDB(name)
    databases.push(upgraded)
    await upgraded.open()
    expect(await upgraded.assets.get('existing')).toBeTruthy()
    expect(upgraded.tables.map((table) => table.name)).not.toContain('portfolioPlans')
  })

  it('adds the planner configuration store without discarding existing data', async () => {
    const name = `test-${crypto.randomUUID()}`
    const legacy = new Dexie(name)
    legacy.version(5).stores({
      assets: 'id, group, archived, updatedAt, symbol',
      liabilities: 'id, term, updatedAt',
      activities: 'id, date, type, assetId',
      snapshots: 'id, period, origin, createdAt',
      quotes: 'id, kind, symbol, fetchedAt',
      tradeFills: 'id, assetId, symbol, date, side, createdAt',
      settings: 'id',
      handles: 'id',
      portfolioPlans: null,
      portfolioBaselines: null,
      portfolioScenarios: null,
    })
    await legacy.open()
    await legacy.table('assets').put(asset({ id: 'existing' }))
    legacy.close()

    const upgraded = new AssetLedgerDB(name)
    databases.push(upgraded)
    await upgraded.open()
    expect(await upgraded.assets.get('existing')).toBeTruthy()
    expect(await upgraded.plannerConfig.count()).toBe(0)
  })
})

describe('counts and emptiness', () => {
  it('counts every table', async () => {
    const database = makeDatabase()
    await database.assets.bulkPut([asset(), asset()])
    await database.activities.put({
      id: 'a1',
      date: '2026-01-01',
      type: 'income',
      amount: 10,
      createdAt: '2026-01-01T00:00:00.000Z',
    })
    await database.liabilities.put(liability())
    await database.quotes.put(quote)
    expect(await dataCounts(database)).toEqual({
      assets: 2,
      liabilities: 1,
      activities: 1,
      snapshots: 0,
      quotes: 1,
      tradeFills: 0,
    })
  })

  it('treats a database with only quotes as empty', async () => {
    const database = makeDatabase()
    await database.quotes.put(quote)
    expect(await isDatabaseEmpty(database)).toBe(true)
  })

  it('treats assets as data', async () => {
    const database = makeDatabase()
    await database.assets.put(asset())
    expect(await isDatabaseEmpty(database)).toBe(false)
  })

  it('treats liabilities as data', async () => {
    const database = makeDatabase()
    await database.liabilities.put(liability())
    expect(await isDatabaseEmpty(database)).toBe(false)
  })

  it('treats activities and snapshots as data', async () => {
    const database = makeDatabase()
    await database.activities.put({
      id: 'a1',
      date: '2026-01-01',
      type: 'income',
      amount: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
    })
    expect(await isDatabaseEmpty(database)).toBe(false)
  })

  it('treats trade fills as data', async () => {
    const database = makeDatabase()
    await database.tradeFills.put(fill)
    expect(await isDatabaseEmpty(database)).toBe(false)
  })

  it('treats planner configuration as data', async () => {
    const database = makeDatabase()
    await database.plannerConfig.put({ id: 'default', ...plannerConfig })
    expect(await isDatabaseEmpty(database)).toBe(false)
  })
})

describe('backup data', () => {
  it('collects tables and preferences', async () => {
    const database = makeDatabase()
    await database.assets.put(asset({ name: 'Wallet' }))
    await database.liabilities.put(liability())
    await database.quotes.put(quote)
    await database.tradeFills.put(fill)
    await database.plannerConfig.put({ id: 'default', ...plannerConfig })
    await updateSettings({ goldBasis: 'market', themeMode: 'light' }, database)

    const collected = await collectBackupData(database)
    expect(collected.assets[0]?.name).toBe('Wallet')
    expect(collected.liabilities).toHaveLength(1)
    expect(collected.quotes).toHaveLength(1)
    expect(collected.tradeFills).toEqual([fill])
    expect(collected.plannerConfig).toEqual(plannerConfig)
    expect(collected.preferences.goldBasis).toBe('market')
    expect(collected.preferences.themeMode).toBe('light')
    expect(collected.activities).toEqual([])
  })

  it('replaces every data table', async () => {
    const database = makeDatabase()
    await database.assets.put(asset({ name: 'Old' }))

    const incoming: BackupData = {
      assets: [asset({ name: 'New' })],
      liabilities: [liability({ name: 'New mortgage' })],
      activities: [],
      snapshots: [],
      quotes: [],
      tradeFills: [fill],
      plannerConfig,
      preferences: { goldBasis: 'buyBack', themeMode: 'system' },
    }
    await replaceAllData(incoming, database)
    const assets = await database.assets.toArray()
    expect(assets).toHaveLength(1)
    expect(assets[0]?.name).toBe('New')
    expect((await database.liabilities.toArray())[0]?.name).toBe('New mortgage')
    expect((await database.tradeFills.toArray())[0]?.id).toBe(fill.id)
    expect((await database.plannerConfig.get('default'))?.targetNav).toBe(5_000_000_000)
  })

  it('deletes data but keeps settings and handles', async () => {
    const database = makeDatabase()
    await database.assets.put(asset())
    await database.liabilities.put(liability())
    await database.tradeFills.put(fill)
    await database.plannerConfig.put({ id: 'default', ...plannerConfig })
    await ensureSettings(database)
    const folder = new MockDirectory()
    await saveBackupHandle(folder.asHandle(), database)

    await deleteAllData(database)
    expect(await database.assets.count()).toBe(0)
    expect(await database.liabilities.count()).toBe(0)
    expect(await database.tradeFills.count()).toBe(0)
    expect(await database.plannerConfig.count()).toBe(0)
    expect(await database.settings.count()).toBe(1)
    expect(await database.handles.count()).toBe(1)
  })
})

describe('backup folder handle', () => {
  it('stores, loads and clears the handle', async () => {
    const database = makeDatabase()
    const folder = new MockDirectory('Ledger backups')
    expect(await loadBackupHandle(database)).toBeNull()

    await saveBackupHandle(folder.asHandle(), database)
    const loaded = await loadBackupHandle(database)
    expect(loaded?.name).toBe('Ledger backups')
    expect(await database.handles.get(BACKUP_FOLDER_ID)).toBeTruthy()

    await clearBackupHandle(database)
    expect(await loadBackupHandle(database)).toBeNull()
  })
})
