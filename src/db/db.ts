import Dexie, { type Table } from 'dexie'
import type {
  Activity,
  Asset,
  BackupData,
  GoogleDriveConfigRecord,
  Liability,
  PlannerConfig,
  PlannerConfigRecord,
  Quote,
  Settings,
  Snapshot,
  StockTradeFill,
  StoredHandle,
} from '../domain/types'
import { PLANNER_CONFIG_ID } from '../domain/types'

export const SETTINGS_ID = 'app' as const
export const BACKUP_FOLDER_ID = 'backup-folder' as const
export const GOOGLE_DRIVE_CONFIG_ID = 'google-drive' as const

export class AssetLedgerDB extends Dexie {
  assets!: Table<Asset, string>
  liabilities!: Table<Liability, string>
  activities!: Table<Activity, string>
  snapshots!: Table<Snapshot, string>
  quotes!: Table<Quote, string>
  tradeFills!: Table<StockTradeFill, string>
  settings!: Table<Settings, string>
  handles!: Table<StoredHandle, string>
  integrations!: Table<GoogleDriveConfigRecord, string>
  plannerConfig!: Table<PlannerConfigRecord, string>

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
    this.version(5).stores({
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
    this.version(6).stores({
      assets: 'id, group, archived, updatedAt, symbol',
      liabilities: 'id, term, updatedAt',
      activities: 'id, date, type, assetId',
      snapshots: 'id, period, origin, createdAt',
      quotes: 'id, kind, symbol, fetchedAt',
      tradeFills: 'id, assetId, symbol, date, side, createdAt',
      settings: 'id',
      handles: 'id',
      plannerConfig: 'id',
      portfolioPlans: null,
      portfolioBaselines: null,
      portfolioScenarios: null,
    })
    this.version(7).stores({
      assets: 'id, group, archived, updatedAt, symbol',
      liabilities: 'id, term, updatedAt',
      activities: 'id, date, type, assetId',
      snapshots: 'id, period, origin, createdAt',
      quotes: 'id, kind, symbol, fetchedAt',
      tradeFills: 'id, assetId, symbol, date, side, createdAt',
      settings: 'id',
      handles: 'id',
      integrations: 'id',
      plannerConfig: 'id',
      portfolioPlans: null,
      portfolioBaselines: null,
      portfolioScenarios: null,
    })
  }
}

export const db = new AssetLedgerDB()

export async function ensureSettings(database: AssetLedgerDB = db): Promise<Settings> {
  const existing = await database.settings.get(SETTINGS_ID)
  if (existing) {
    const hasValidTheme =
      existing.themeMode === 'system' ||
      existing.themeMode === 'light' ||
      existing.themeMode === 'dark'
    const hasSurplusPreference =
      typeof existing.showSurplusInNetWorthChange === 'boolean'
    if (hasValidTheme && hasSurplusPreference) {
      return existing
    }
    const migrated: Settings = {
      ...existing,
      ...(hasValidTheme ? {} : { themeMode: 'system' as const }),
      ...(hasSurplusPreference ? {} : { showSurplusInNetWorthChange: true }),
    }
    await database.settings.put(migrated)
    return migrated
  }
  const now = new Date().toISOString()
  const settings: Settings = {
    id: SETTINGS_ID,
    goldBasis: 'buyBack',
    themeMode: 'system',
    showSurplusInNetWorthChange: true,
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
}

export async function dataCounts(database: AssetLedgerDB = db): Promise<DataCounts> {
  const [assets, liabilities, activities, snapshots, quotes, tradeFills] = await Promise.all([
    database.assets.count(),
    database.liabilities.count(),
    database.activities.count(),
    database.snapshots.count(),
    database.quotes.count(),
    database.tradeFills.count(),
  ])
  return {
    assets,
    liabilities,
    activities,
    snapshots,
    quotes,
    tradeFills,
  }
}

/** Quotes do not count as user data; everything else does. */
export async function isDatabaseEmpty(database: AssetLedgerDB = db): Promise<boolean> {
  const [counts, plannerConfig] = await Promise.all([
    dataCounts(database),
    database.plannerConfig.count(),
  ])
  return (
    counts.assets === 0 &&
    counts.liabilities === 0 &&
    counts.activities === 0 &&
    counts.snapshots === 0 &&
    counts.tradeFills === 0 &&
    plannerConfig === 0
  )
}

function configWithoutId(record: PlannerConfigRecord): PlannerConfig {
  const { id, ...config } = record
  void id
  return config
}

export async function collectBackupData(database: AssetLedgerDB = db): Promise<BackupData> {
  const [assets, liabilities, activities, snapshots, quotes, tradeFills, settings, planner] =
    await Promise.all([
      database.assets.toArray(),
      database.liabilities.toArray(),
      database.activities.toArray(),
      database.snapshots.toArray(),
      database.quotes.toArray(),
      database.tradeFills.toArray(),
      ensureSettings(database),
      database.plannerConfig.get(PLANNER_CONFIG_ID),
    ])
  return {
    assets,
    liabilities,
    activities,
    snapshots,
    quotes,
    tradeFills,
    ...(planner ? { plannerConfig: configWithoutId(planner) } : {}),
    preferences: {
      goldBasis: settings.goldBasis,
      themeMode: settings.themeMode,
      showSurplusInNetWorthChange:
        settings.showSurplusInNetWorthChange !== false,
    },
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
      database.plannerConfig,
    ],
    async () => {
      await Promise.all([
        database.assets.clear(),
        database.liabilities.clear(),
        database.activities.clear(),
        database.snapshots.clear(),
        database.quotes.clear(),
        database.tradeFills.clear(),
        database.plannerConfig.clear(),
      ])
      await database.assets.bulkPut(data.assets)
      await database.liabilities.bulkPut(data.liabilities)
      await database.activities.bulkPut(data.activities)
      await database.snapshots.bulkPut(data.snapshots)
      await database.quotes.bulkPut(data.quotes)
      await database.tradeFills.bulkPut(data.tradeFills)
      if (data.plannerConfig) {
        await database.plannerConfig.put({
          id: PLANNER_CONFIG_ID,
          ...data.plannerConfig,
        })
      }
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
      database.plannerConfig,
    ],
    async () => {
      await Promise.all([
        database.assets.clear(),
        database.liabilities.clear(),
        database.activities.clear(),
        database.snapshots.clear(),
        database.quotes.clear(),
        database.tradeFills.clear(),
        database.plannerConfig.clear(),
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

export async function loadGoogleDriveConfig(
  database: AssetLedgerDB = db,
): Promise<GoogleDriveConfigRecord | null> {
  const stored = await database.integrations.get(GOOGLE_DRIVE_CONFIG_ID)
  if (!stored) return null
  if (stored.provider !== 'google-drive') return null
  return stored
}

export async function saveGoogleDriveConfig(
  config: GoogleDriveConfigRecord,
  database: AssetLedgerDB = db,
): Promise<GoogleDriveConfigRecord> {
  const record: GoogleDriveConfigRecord = {
    ...config,
    id: GOOGLE_DRIVE_CONFIG_ID,
    provider: 'google-drive',
  }
  await database.integrations.put(record)
  return record
}

export async function clearGoogleDriveConfig(
  database: AssetLedgerDB = db,
): Promise<void> {
  await database.integrations.delete(GOOGLE_DRIVE_CONFIG_ID)
}
