export type Locale = 'en' | 'vi'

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
}

export type LiquidityLevel = 'high' | 'medium' | 'low'

export type PlanningTargetType = 'nominal' | 'real'

export type ContributionTiming = 'beginning_of_month' | 'end_of_month'

export type PlanningRiskProfileName = 'conservative' | 'moderate' | 'aggressive'

export type CapitalPreservationPriority = 'low' | 'medium' | 'high'

export type ScenarioMode = 'manual' | 'automatic'

export type ScenarioStatus = 'draft' | 'calculated' | 'infeasible' | 'error'

export type OptimizationStatus = 'not_run' | 'feasible' | 'infeasible' | 'error'

export type OptimizationObjective = 'minimum_variance'

export type MarketScenario = 'bull' | 'base' | 'bear'

export type GoalStatus = 'achieved' | 'not_achieved' | 'incomplete'

export type PortfolioActionKind = 'buy' | 'sell' | 'hold'

export interface PlanningObjective {
  /** Target total net worth at the target date, in whole VND. */
  targetNav: number
  /** Local ISO date, YYYY-MM-DD. */
  targetDate: string
  targetType: PlanningTargetType
  /** Effective annual inflation as a decimal fraction. */
  inflationRate: number
  /** External monthly contribution into the investable portfolio, whole VND. */
  monthlyContribution: number
  /** Effective annual external contribution growth as a decimal fraction. */
  contributionGrowthRate: number
  contributionTiming: ContributionTiming
}

export interface PlanningRiskProfile {
  profile: PlanningRiskProfileName
  targetAnnualVolatility: number
  maximumDrawdownTolerance: number
  minimumLiquidAllocation: number
  maximumIlliquidAllocation?: number
  capitalPreservation: CapitalPreservationPriority
}

export interface PortfolioPlan {
  id: string
  name: string
  description?: string
  status: 'active' | 'archived'
  baseCurrency: 'VND'
  objective: PlanningObjective
  riskProfile: PlanningRiskProfile
  baselineId: string
  activeScenarioId?: string
  createdAt: string
  updatedAt: string
}

export interface PlanningBaselineAsset {
  assetId: string
  name: string
  group: AssetGroup
  /** Immutable copy of the asset value at capture time, whole VND. */
  value: number
  /** Assets are only captured while active, so this is always false. */
  archived: boolean
  symbol?: string
  sector?: string
  investable: boolean
  liquidity: LiquidityLevel
  exclusionNote?: string
}

export interface PlanningBaselineLiability {
  liabilityId: string
  name: string
  term: LiabilityTerm
  amount: number
}

export interface PlanningBaselineTotals {
  totalAssets: number
  totalLiabilities: number
  totalNav: number
  investableAssetValue: number
  nonInvestableAssetValue: number
  liquidAssetValue: number
}

export interface PortfolioBaseline {
  id: string
  planId: string
  capturedAt: string
  source: 'live_assets'
  assets: PlanningBaselineAsset[]
  liabilities: PlanningBaselineLiability[]
  totals: PlanningBaselineTotals
}

export interface AssetGroupAssumption {
  group: AssetGroup
  enabled: boolean
  expectedAnnualReturn: number | null
  annualVolatility: number | null
  minimumWeight: number
  maximumWeight: number
  liquidity: LiquidityLevel
}

export interface CorrelationAssumption {
  groupA: AssetGroup
  groupB: AssetGroup
  correlation: number
}

export interface MarketReturns {
  bull: Partial<Record<AssetGroup, number>>
  base: Partial<Record<AssetGroup, number>>
  bear: Partial<Record<AssetGroup, number>>
}

export interface PortfolioScenarioAssumptions {
  assetGroups: AssetGroupAssumption[]
  correlations: CorrelationAssumption[]
  marketReturns: MarketReturns
}

export interface PortfolioScenarioOptimization {
  status: OptimizationStatus
  objective: OptimizationObjective
  message?: string
  iterations?: number
}

export interface PortfolioScenarioResult {
  calculationVersion: number
  calculatedAt: string
  requiredAnnualReturn: number | null
  expectedAnnualReturn: number | null
  annualVolatility: number | null
  projectedNavAtTargetDate: Record<MarketScenario, number>
  goalGapAtTargetDate: Record<MarketScenario, number>
  totalExternalContributions: number
  goalStatus: Record<MarketScenario, GoalStatus>
}

export interface PlanningLiabilityAssumption {
  annualInterestRate: number
  monthlyPayment: number
}

export interface MonteCarloAssumptions {
  trials: number
  seed: number
  distribution: 'normal'
}

export interface HistoricalReturnRow {
  label: string
  returns: Partial<Record<AssetGroup, number>>
}

export interface AdvancedPlanningAssumptions {
  /** Effective annual growth for non-investable asset groups. */
  nonInvestableGrowth: Partial<Record<AssetGroup, number>>
  liability: PlanningLiabilityAssumption
  sellTaxRate: number
  monteCarlo: MonteCarloAssumptions
  historicalReturns: HistoricalReturnRow[]
}

export interface PortfolioScenario {
  id: string
  planId: string
  name: string
  mode: ScenarioMode
  status: ScenarioStatus
  baselineId: string
  /**
   * Objective and risk profile are copied into the scenario so a saved result
   * stays reproducible after the plan-level defaults change.
   */
  objective: PlanningObjective
  riskProfile: PlanningRiskProfile
  assumptions: PortfolioScenarioAssumptions
  advanced?: AdvancedPlanningAssumptions
  allocation: Partial<Record<AssetGroup, number>>
  optimization?: PortfolioScenarioOptimization
  result?: PortfolioScenarioResult
  createdAt: string
  updatedAt: string
}

export interface PortfolioProjectionPoint {
  period: string
  marketScenario: MarketScenario
  investablePortfolioValue: number
  totalNav: number
  cumulativeExternalContributions: number
}

export interface PortfolioAction {
  group: AssetGroup
  currentInvestableValue: number
  currentWeight: number
  targetValue: number
  targetWeight: number
  adjustmentValue: number
  action: PortfolioActionKind
  estimatedTax?: number
  netAdjustmentValue?: number
}

export interface BackupData {
  assets: Asset[]
  liabilities: Liability[]
  activities: Activity[]
  snapshots: Snapshot[]
  quotes: Quote[]
  tradeFills: StockTradeFill[]
  portfolioPlans: PortfolioPlan[]
  portfolioBaselines: PortfolioBaseline[]
  portfolioScenarios: PortfolioScenario[]
  preferences: BackupPreferences
}

export const BACKUP_FORMAT = 'asset-ledger-backup'
export const BACKUP_VERSION = 4
export type BackupVersion = 1 | 2 | 3 | typeof BACKUP_VERSION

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
