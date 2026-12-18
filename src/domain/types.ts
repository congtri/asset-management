export type Locale = 'vi'

export const ASSET_GROUPS = [
  'cash',
  'savings',
  'stocks',
  'gold',
  'realEstate',
  'other',
] as const

export type AssetGroup = (typeof ASSET_GROUPS)[number]

export interface GroupMeta {
  id: AssetGroup
  label: string
  short: string
  color: string
}

export const GROUP_META: Record<AssetGroup, GroupMeta> = {
  cash: { id: 'cash', label: 'Cash', short: 'Cash', color: '#1f8a65' },
  savings: { id: 'savings', label: 'Savings', short: 'Savings', color: '#3f6fd1' },
  stocks: { id: 'stocks', label: 'Stocks', short: 'Stocks', color: '#6f42c1' },
  gold: { id: 'gold', label: 'Gold', short: 'Gold', color: '#c9a227' },
  realEstate: { id: 'realEstate', label: 'Real estate', short: 'Property', color: '#e07a36' },
  other: { id: 'other', label: 'Other', short: 'Other', color: '#58606d' },
}

export type PriceKind = 'stock' | 'gold'

export interface Asset {
  id: string
  name: string
  group: AssetGroup
  /** Current value in whole VND. */
  value: number
  quantity?: number
  unit?: string
  unitPrice?: number
  /** Price paid per unit in whole VND, used as the cost basis. */
  buyPrice?: number
  /**
   * Exact total paid for the holding in whole VND. Takes precedence over
   * `buyPrice × quantity`, so entering a total such as 124,930,000 for 8 chỉ
   * is not mistaken for a per-unit price.
   */
  buyTotal?: number
  /** Gold shop buy-in price per asset unit: what you receive when you sell. */
  shopBuyPrice?: number
  /** Gold shop sell-out price per asset unit: what the shop charges. */
  shopSellPrice?: number
  priceKind?: PriceKind
  symbol?: string
  sector?: string
  note?: string
  archived: boolean
  createdAt: string
  updatedAt: string
}

export type TradeSide = 'buy' | 'sell'

export interface StockTradeFill {
  id: string
  assetId: string
  symbol: string
  date: string
  side: TradeSide
  quantity: number
  price: number
  grossAmount: number
  fees: number
  taxes: number
  plannedPrice?: number
  sector?: string
  note?: string
  positionQuantityAfter: number
  positionCostAfter: number
  costBasisRemoved?: number
  realizedPnl?: number
  /** Cash asset changed by this fill, when settlement updates the ledger. */
  cashAssetId?: string
  /** Signed cash delta applied to `cashAssetId`. */
  cashDelta?: number
  createdAt: string
}

export const ACTIVITY_TYPES = [
  'income',
  'expense',
  'interestPaid',
  'dividend',
  'interestReceived',
  'principalRepaid',
] as const

export type ActivityType = (typeof ACTIVITY_TYPES)[number]

export const LIABILITY_TERMS = ['shortTerm', 'longTerm'] as const

export type LiabilityTerm = (typeof LIABILITY_TERMS)[number]

export interface Liability {
  id: string
  name: string
  term: LiabilityTerm
  amount: number
  note?: string
  createdAt: string
  updatedAt: string
}

export interface Activity {
  id: string
  /** Local date, YYYY-MM-DD. */
  date: string
  type: ActivityType
  /** Positive amount in whole VND. */
  amount: number
  assetId?: string
  note?: string
  createdAt: string
}

export type SnapshotOrigin = 'captured' | 'manual'

export interface Snapshot {
  id: string
  /** Quarter key for legacy/manual snapshots, or an exact YYYY-MM-DD date. */
  period: string
  groups: Record<AssetGroup, number>
  /** Total outstanding liabilities at this snapshot; absent on legacy snapshots. */
  liabilities?: number
  total: number
  origin: SnapshotOrigin
  note?: string
  createdAt: string
}

export interface Quote {
  id: string
  kind: PriceKind
  symbol: string
  market: number
  buyBack: number
  currency: 'VND'
  fetchedAt: string
  source: 'dummy' | 'vang.today' | 'dnse' | 'yahoo' | 'cafef'
}

export interface EncryptionSettings {
  salt: string
  iterations: number
  verifier: string
}

export type ThemeMode = 'system' | 'light' | 'dark'

export interface Settings {
  id: 'app'
  goldBasis: 'buyBack' | 'market'
  themeMode: ThemeMode
  /** Whether income/expense surplus is included in net-worth change analysis. Defaults to true. */
  showSurplusInNetWorthChange?: boolean
  onboardingComplete: boolean
  encryption: EncryptionSettings | null
  lastBackupAt?: string
  lastRestoreAt?: string
  createdAt: string
  updatedAt: string
}

export interface BackupPreferences {
  goldBasis: Settings['goldBasis']
  themeMode: ThemeMode
  showSurplusInNetWorthChange?: boolean
}

export const PLANNER_GROUPS = [
  'gold',
  'cash',
  'savings',
  'stocks',
  'realEstate',
  'other',
] as const

export type PlannerGroup = (typeof PLANNER_GROUPS)[number]

export type PlannerAllocation = Record<PlannerGroup, number>

export const PLANNER_SCENARIOS = ['bear', 'base', 'bull'] as const

export type PlannerScenario = (typeof PLANNER_SCENARIOS)[number]

export type PlannerScenarioChoice = PlannerScenario | 'custom'

export type PlannerTargetMode = 'real' | 'nominal'

export interface PlannerConfig {
  version: 1
  /** Target entered by the user, in whole VND. */
  targetNav: number
  targetMode: PlannerTargetMode
  years: number
  /** 0.05 = 5%. */
  inflationRate: number
  /** Whole VND contributed at the end of each month. */
  monthlyContribution: number
  scenario: PlannerScenarioChoice
  allocation: PlannerAllocation
  /** Annual return the user hopes to earn. Null when not entered. */
  desiredReturn: number | null
  /** Values in use, annual decimals. */
  returns: Record<PlannerGroup, number>
  /** Annual decimals. */
  volatility: Record<PlannerGroup, number>
  /** Simplifying single correlation, 0..1. */
  correlation: number
  updatedAt: string
}

export interface PlannerConfigRecord extends PlannerConfig {
  id: 'default'
}

export const PLANNER_CONFIG_ID = 'default' as const

export interface BackupData {
  assets: Asset[]
  liabilities: Liability[]
  activities: Activity[]
  snapshots: Snapshot[]
  quotes: Quote[]
  tradeFills: StockTradeFill[]
  plannerConfig?: PlannerConfig
  preferences: BackupPreferences
}

export const BACKUP_FORMAT = 'asset-ledger-backup'
export const BACKUP_VERSION = 6
export type BackupVersion = 1 | 2 | 3 | 4 | 5 | typeof BACKUP_VERSION

export interface BackupEnvelope {
  format: typeof BACKUP_FORMAT
  version: BackupVersion
  exportedAt: string
  encrypted: false
  data: BackupData
}

export interface EncryptedBackupEnvelope {
  format: typeof BACKUP_FORMAT
  version: BackupVersion
  exportedAt: string
  encrypted: true
  kdf: {
    name: 'PBKDF2'
    hash: 'SHA-256'
    iterations: number
    salt: string
  }
  cipher: {
    name: 'AES-GCM'
    iv: string
  }
  data: string
}

export type AnyBackupEnvelope = BackupEnvelope | EncryptedBackupEnvelope

export interface StoredHandle {
  id: string
  handle: FileSystemDirectoryHandle
}

/**
 * Non-sensitive Google Drive connection metadata. OAuth access tokens are
 * never written here; they live in memory for the current session only.
 */
export interface GoogleDriveConfig {
  provider: 'google-drive'
  connected: boolean
  accountEmail: string | null
  rootFolderName: string
  rootFolderId: string | null
  backupFolderId: string | null
  exportFolderId: string | null
  /** 0 keeps every backup. A positive number prunes older regular backups. */
  retentionLimit: number
  lastBackupAt: string | null
  lastSyncAt: string | null
  connectedAt: string
  updatedAt: string
}

export interface GoogleDriveConfigRecord extends GoogleDriveConfig {
  id: 'google-drive'
}
