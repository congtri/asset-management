import Dexie, { type Table } from 'dexie'
import type {
  Activity,
  Asset,
  BackupData,
  Liability,
  PortfolioBaseline,
  PortfolioPlan,
  PortfolioScenario,
  Quote,
  Settings,
  Snapshot,
  StockTradeFill,
  StoredHandle,
} from '../domain/types'

export const SETTINGS_ID = 'app' as const
export const BACKUP_FOLDER_ID = 'backup-folder' as const

export class AssetLedgerDB extends Dexie {
  assets!: Table<Asset, string>
  liabilities!: Table<Liability, string>
  activities!: Table<Activity, string>
  snapshots!: Table<Snapshot, string>
  quotes!: Table<Quote, string>
  tradeFills!: Table<StockTradeFill, string>
  settings!: Table<Settings, string>
  handles!: Table<StoredHandle, string>
  portfolioPlans!: Table<PortfolioPlan, string>
  portfolioBaselines!: Table<PortfolioBaseline, string>
  portfolioScenarios!: Table<PortfolioScenario, string>

  constructor(name = 'asset-ledger') {
    super(name)
    this.version(1).stores({
      assets: 'id, group, archived, updatedAt',
      activities: 'id, date, type, assetId',
      snapshots: 'id, period, origin, createdAt',
      quotes: 'id, kind, symbol, fetchedAt',
      settings: 'id',
      handles: 'id',
    })
    this.version(2).stores({
      assets: 'id, group, archived, updatedAt',
      liabilities: 'id, term, updatedAt',
      activities: 'id, date, type, assetId',
      snapshots: 'id, period, origin, createdAt',
      quotes: 'id, kind, symbol, fetchedAt',
      settings: 'id',
      handles: 'id',
    })
    this.version(3).stores({
      assets: 'id, group, archived, updatedAt, symbol',
      liabilities: 'id, term, updatedAt',
      activities: 'id, date, type, assetId',
      snapshots: 'id, period, origin, createdAt',
      quotes: 'id, kind, symbol, fetchedAt',
      tradeFills: 'id, assetId, symbol, date, side, createdAt',
      settings: 'id',
      handles: 'id',
    })
    this.version(4).stores({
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
  }
}

export const db = new AssetLedgerDB()

export async function ensureSettings(database: AssetLedgerDB = db): Promise<Settings> {
  const existing = await database.settings.get(SETTINGS_ID)
  if (existing) {
    if (
      existing.themeMode === 'system' ||
      existing.themeMode === 'light' ||
      existing.themeMode === 'dark'
    ) {
      return existing
    }
    const migrated = { ...existing, themeMode: 'system' as const }
    await database.settings.put(migrated)
    return migrated
  }
  const now = new Date().toISOString()
  const settings: Settings = {
    id: SETTINGS_ID,
    goldBasis: 'buyBack',
    themeMode: 'system',
    onboardingComplete: false,
    encryption: null,
    createdAt: now,
    updatedAt: now,
  }
  await database.settings.put(settings)
  return settings
}

export async function updateSettings(
  patch: Partial<Omit<Settings, 'id' | 'createdAt'>>,
  database: AssetLedgerDB = db,
): Promise<Settings> {
  const current = await ensureSettings(database)
  const next: Settings = {
    ...current,
    ...patch,
    id: SETTINGS_ID,
    updatedAt: new Date().toISOString(),
  }
  await database.settings.put(next)
  return next
}

export interface DataCounts {
  assets: number
  liabilities: number
  activities: number
  snapshots: number
  quotes: number
  tradeFills: number
  portfolioPlans: number
  portfolioBaselines: number
  portfolioScenarios: number
}

export async function dataCounts(database: AssetLedgerDB = db): Promise<DataCounts> {
  const [
    assets,
    liabilities,
    activities,
    snapshots,
    quotes,
    tradeFills,
    portfolioPlans,
    portfolioBaselines,
    portfolioScenarios,
  ] = await Promise.all([
    database.assets.count(),
    database.liabilities.count(),
    database.activities.count(),
    database.snapshots.count(),
    database.quotes.count(),
    database.tradeFills.count(),
    database.portfolioPlans.count(),
    database.portfolioBaselines.count(),
    database.portfolioScenarios.count(),
  ])
  return {
    assets,
    liabilities,
    activities,
    snapshots,
    quotes,
    tradeFills,
    portfolioPlans,
    portfolioBaselines,
    portfolioScenarios,
  }
}

/** Quotes do not count as user data; everything else does. */
export async function isDatabaseEmpty(database: AssetLedgerDB = db): Promise<boolean> {
  const counts = await dataCounts(database)
  return (
    counts.assets === 0 &&
    counts.liabilities === 0 &&
    counts.activities === 0 &&
    counts.snapshots === 0 &&
    counts.tradeFills === 0 &&
    counts.portfolioPlans === 0 &&
    counts.portfolioBaselines === 0 &&
    counts.portfolioScenarios === 0
  )
}

export async function collectBackupData(database: AssetLedgerDB = db): Promise<BackupData> {
  const [
    assets,
    liabilities,
    activities,
    snapshots,
    quotes,
    tradeFills,
    portfolioPlans,
    portfolioBaselines,
    portfolioScenarios,
    settings,
  ] = await Promise.all([
    database.assets.toArray(),
    database.liabilities.toArray(),
    database.activities.toArray(),
    database.snapshots.toArray(),
    database.quotes.toArray(),
    database.tradeFills.toArray(),
    database.portfolioPlans.toArray(),
    database.portfolioBaselines.toArray(),
    database.portfolioScenarios.toArray(),
    ensureSettings(database),
  ])
  return {
    assets,
    liabilities,
    activities,
    snapshots,
    quotes,
    tradeFills,
    portfolioPlans,
    portfolioBaselines,
    portfolioScenarios,
    preferences: { goldBasis: settings.goldBasis, themeMode: settings.themeMode },
  }
}

export async function replaceAllData(
  data: BackupData,
  database: AssetLedgerDB = db,
): Promise<void> {
  await database.transaction(
    'rw',
    [
      database.assets,
      database.liabilities,
      database.activities,
      database.snapshots,
      database.quotes,
      database.tradeFills,
      database.portfolioPlans,
      database.portfolioBaselines,
      database.portfolioScenarios,
    ],
    async () => {
      await Promise.all([
        database.assets.clear(),
        database.liabilities.clear(),
        database.activities.clear(),
        database.snapshots.clear(),
        database.quotes.clear(),
        database.tradeFills.clear(),
        database.portfolioPlans.clear(),
        database.portfolioBaselines.clear(),
        database.portfolioScenarios.clear(),
      ])
      await database.assets.bulkPut(data.assets)
      await database.liabilities.bulkPut(data.liabilities)
      await database.activities.bulkPut(data.activities)
      await database.snapshots.bulkPut(data.snapshots)
      await database.quotes.bulkPut(data.quotes)
      await database.tradeFills.bulkPut(data.tradeFills)
      await database.portfolioPlans.bulkPut(data.portfolioPlans)
      await database.portfolioBaselines.bulkPut(data.portfolioBaselines)
      await database.portfolioScenarios.bulkPut(data.portfolioScenarios)
    },
  )
}

export async function deleteAllData(database: AssetLedgerDB = db): Promise<void> {
  await database.transaction(
    'rw',
    [
      database.assets,
      database.liabilities,
      database.activities,
      database.snapshots,
      database.quotes,
      database.tradeFills,
      database.portfolioPlans,
      database.portfolioBaselines,
      database.portfolioScenarios,
    ],
    async () => {
      await Promise.all([
        database.assets.clear(),
        database.liabilities.clear(),
        database.activities.clear(),
        database.snapshots.clear(),
        database.quotes.clear(),
        database.tradeFills.clear(),
        database.portfolioPlans.clear(),
        database.portfolioBaselines.clear(),
        database.portfolioScenarios.clear(),
      ])
    },
  )
}

export async function saveBackupHandle(
  handle: FileSystemDirectoryHandle,
  database: AssetLedgerDB = db,
): Promise<void> {
  await database.handles.put({ id: BACKUP_FOLDER_ID, handle })
}

export async function loadBackupHandle(
  database: AssetLedgerDB = db,
): Promise<FileSystemDirectoryHandle | null> {
  const stored = await database.handles.get(BACKUP_FOLDER_ID)
  return stored?.handle ?? null
}

export async function clearBackupHandle(database: AssetLedgerDB = db): Promise<void> {
  await database.handles.delete(BACKUP_FOLDER_ID)
}
