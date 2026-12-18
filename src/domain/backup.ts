import {
  DEFAULT_ITERATIONS,
  createVerifier,
  deriveKey,
  decryptText,
  encryptText,
  randomSalt,
} from './crypto'
import {
  ACTIVITY_TYPES,
  ASSET_GROUPS,
  BACKUP_FORMAT,
  BACKUP_VERSION,
  LIABILITY_TERMS,
  PLANNER_GROUPS,
  PLANNER_SCENARIOS,
  type Activity,
  type AnyBackupEnvelope,
  type Asset,
  type BackupData,
  type EncryptedBackupEnvelope,
  type EncryptionSettings,
  type Liability,
  type PlannerAllocation,
  type PlannerConfig,
  type PlannerGroup,
  type Quote,
  type Snapshot,
  type StockTradeFill,
} from './types'
import { isValidIsoDate, isValidPeriod } from './periods'
import { normalizeAllocation } from './planner'

export type BackupErrorCode =
  | 'not-a-backup'
  | 'unsupported-version'
  | 'invalid-data'
  | 'wrong-password'
  | 'password-required'
  | 'empty-database'
  | 'folder-permission'

export class BackupError extends Error {
  readonly code: BackupErrorCode

  constructor(code: BackupErrorCode) {
    super(code)
    this.name = 'BackupError'
    this.code = code
  }
}

const BACKUP_NAME_RE =
  /^asset-backup-(\d{4}-\d{2}-\d{2}T\d{6})(?:-[a-z0-9-]+)?(?:\.enc)?\.json$/

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function backupStamp(at: Date = new Date()): string {
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(
    at.getHours(),
  )}${pad(at.getMinutes())}${pad(at.getSeconds())}`
}

export function slugifyTag(tag: string): string {
  return tag
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

export interface BackupNameOptions {
  tag?: string
  encrypted?: boolean
}

export function backupFileName(
  at: Date = new Date(),
  options: BackupNameOptions = {},
): string {
  const { tag, encrypted = false } = options
  const slug = tag ? slugifyTag(tag) : ''
  const suffix = encrypted ? '.enc.json' : '.json'
  return `asset-backup-${backupStamp(at)}${slug ? `-${slug}` : ''}${suffix}`
}

export function isBackupFileName(name: string): boolean {
  return BACKUP_NAME_RE.test(name)
}

export function isPinnedBackup(name: string): boolean {
  return name.includes('-snapshot-') || name.includes('-pre-restore')
}

export function isEncryptedBackupName(name: string): boolean {
  return name.endsWith('.enc.json')
}

export function backupStampOf(name: string): string | null {
  const match = BACKUP_NAME_RE.exec(name)
  return match?.[1] ?? null
}

/**
 * Pinned backups are never pruned. Regular backups keep the newest `keep`;
 * everything older is returned for deletion.
 */
export function selectPrunable(names: string[], keep = 30): string[] {
  const regular = names
    .filter((name) => isBackupFileName(name) && !isPinnedBackup(name))
    .sort((a, b) => (backupStampOf(b) ?? '').localeCompare(backupStampOf(a) ?? '') || b.localeCompare(a))
  return regular.slice(Math.max(0, keep))
}

export function buildEnvelope(data: BackupData, at: Date = new Date()): AnyBackupEnvelope {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: at.toISOString(),
    encrypted: false,
    data,
  }
}

export function serializeEnvelope(envelope: AnyBackupEnvelope): string {
  return JSON.stringify(envelope, null, 2)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function optionalFiniteNumber(value: unknown): boolean {
  return value === undefined || (typeof value === 'number' && Number.isFinite(value))
}

function isAsset(value: unknown): value is Asset {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.value === 'number' &&
    Number.isFinite(value.value) &&
    ASSET_GROUPS.includes(value.group as Asset['group']) &&
    (value.archived === undefined || typeof value.archived === 'boolean') &&
    (value.symbol === undefined || typeof value.symbol === 'string') &&
    (value.sector === undefined || typeof value.sector === 'string') &&
    (value.note === undefined || typeof value.note === 'string') &&
    optionalFiniteNumber(value.buyPrice) &&
    optionalFiniteNumber(value.buyTotal) &&
    optionalFiniteNumber(value.shopBuyPrice) &&
    optionalFiniteNumber(value.shopSellPrice)
  )
}

function isTradeFill(value: unknown): value is StockTradeFill {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.assetId === 'string' &&
    typeof value.symbol === 'string' &&
    typeof value.date === 'string' &&
    isValidIsoDate(value.date) &&
    (value.side === 'buy' || value.side === 'sell') &&
    typeof value.quantity === 'number' &&
    Number.isSafeInteger(value.quantity) &&
    value.quantity > 0 &&
    typeof value.price === 'number' &&
    Number.isSafeInteger(value.price) &&
    value.price > 0 &&
    typeof value.grossAmount === 'number' &&
    Number.isSafeInteger(value.grossAmount) &&
    typeof value.fees === 'number' &&
    Number.isSafeInteger(value.fees) &&
    value.fees >= 0 &&
    typeof value.taxes === 'number' &&
    Number.isSafeInteger(value.taxes) &&
    value.taxes >= 0 &&
    (value.plannedPrice === undefined ||
      (typeof value.plannedPrice === 'number' &&
        Number.isSafeInteger(value.plannedPrice) &&
        value.plannedPrice > 0)) &&
    (value.costBasisRemoved === undefined ||
      (typeof value.costBasisRemoved === 'number' &&
        Number.isSafeInteger(value.costBasisRemoved) &&
        value.costBasisRemoved >= 0)) &&
    (value.realizedPnl === undefined ||
      (typeof value.realizedPnl === 'number' && Number.isSafeInteger(value.realizedPnl))) &&
    (value.sector === undefined || typeof value.sector === 'string') &&
    (value.note === undefined || typeof value.note === 'string') &&
    typeof value.positionQuantityAfter === 'number' &&
    Number.isFinite(value.positionQuantityAfter) &&
    value.positionQuantityAfter >= 0 &&
    typeof value.positionCostAfter === 'number' &&
    Number.isSafeInteger(value.positionCostAfter) &&
    value.positionCostAfter >= 0 &&
    (value.cashAssetId === undefined || typeof value.cashAssetId === 'string') &&
    (value.cashDelta === undefined || Number.isSafeInteger(value.cashDelta)) &&
    (value.cashAssetId === undefined) === (value.cashDelta === undefined) &&
    typeof value.createdAt === 'string'
  )
}

function isActivity(value: unknown): value is Activity {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.date === 'string' &&
    typeof value.amount === 'number' &&
    Number.isFinite(value.amount) &&
    ACTIVITY_TYPES.includes(value.type as Activity['type'])
  )
}

function isLiability(value: unknown): value is Liability {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    LIABILITY_TERMS.includes(value.term as Liability['term']) &&
    typeof value.amount === 'number' &&
    Number.isFinite(value.amount) &&
    value.amount >= 0 &&
    (value.note === undefined || typeof value.note === 'string') &&
    typeof value.createdAt === 'string' &&
    typeof value.updatedAt === 'string'
  )
}

function isSnapshot(value: unknown): value is Snapshot {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.period === 'string' &&
    (isValidPeriod(value.period) || isValidIsoDate(value.period)) &&
    typeof value.total === 'number' &&
    Number.isFinite(value.total) &&
    isRecord(value.groups) &&
    (value.liabilities === undefined ||
      (typeof value.liabilities === 'number' &&
        Number.isFinite(value.liabilities) &&
        value.liabilities >= 0))
  )
}

function isQuote(value: unknown): value is Quote {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    (value.kind === 'stock' || value.kind === 'gold') &&
    typeof value.symbol === 'string' &&
    typeof value.market === 'number' &&
    typeof value.buyBack === 'number'
  )
}

function strictArray<T>(value: unknown, guard: (item: unknown) => item is T): T[] {
  if (!Array.isArray(value)) throw new BackupError('invalid-data')
  if (!value.every(guard)) throw new BackupError('invalid-data')
  return value
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isFiniteRate(value: unknown, min: number, max: number): value is number {
  return isFiniteNumber(value) && value >= min && value <= max
}

function isGroupRates(
  value: unknown,
  groups: readonly string[],
  min: number,
  max: number,
): boolean {
  if (!isRecord(value)) return false
  return groups.every((group) => isFiniteRate(value[group], min, max))
}

function plannerAllocationOf(value: unknown): PlannerAllocation | null {
  if (!isRecord(value)) return null
  let total = 0
  for (const group of PLANNER_GROUPS) {
    const share = value[group]
    if (group === 'other' && share === undefined) continue
    if (!isFiniteRate(share, 0, 1)) return null
    total += share
  }
  if (total > 1 + 1e-9) return null
  return normalizeAllocation(value as Partial<Record<PlannerGroup, number>>)
}

function isPlannerConfig(value: unknown): value is PlannerConfig {
  if (!isRecord(value)) return false
  if (!plannerAllocationOf(value.allocation)) return false
  return (
    value.version === 1 &&
    isFiniteNumber(value.targetNav) &&
    value.targetNav >= 0 &&
    (value.targetMode === 'real' || value.targetMode === 'nominal') &&
    isFiniteNumber(value.years) &&
    Number.isInteger(value.years) &&
    value.years >= 1 &&
    value.years <= 40 &&
    isFiniteRate(value.inflationRate, 0, 0.3) &&
    isFiniteNumber(value.monthlyContribution) &&
    value.monthlyContribution >= 0 &&
    (value.scenario === 'custom' ||
      PLANNER_SCENARIOS.includes(value.scenario as (typeof PLANNER_SCENARIOS)[number])) &&
    (value.desiredReturn === undefined ||
      value.desiredReturn === null ||
      isFiniteRate(value.desiredReturn, -1, 5)) &&
    isGroupRates(value.returns, PLANNER_GROUPS, -1, 5) &&
    isGroupRates(value.volatility, PLANNER_GROUPS, 0, 5) &&
    isFiniteRate(value.correlation, 0, 1) &&
    typeof value.updatedAt === 'string'
  )
}

function optionalPlannerConfig(value: unknown): PlannerConfig | undefined {
  if (value === undefined) return undefined
  if (!isPlannerConfig(value)) throw new BackupError('invalid-data')
  return {
    ...value,
    allocation: normalizeAllocation(value.allocation),
    desiredReturn:
      typeof value.desiredReturn === 'number' && Number.isFinite(value.desiredReturn)
        ? value.desiredReturn
        : null,
  }
}

export function validateBackupData(value: unknown): BackupData {
  if (!isRecord(value)) throw new BackupError('invalid-data')
  const preferences = isRecord(value.preferences) ? value.preferences : {}
  return {
    assets: strictArray(value.assets, isAsset),
    liabilities:
      value.liabilities === undefined ? [] : strictArray(value.liabilities, isLiability),
    activities: strictArray(value.activities, isActivity),
    snapshots: strictArray(value.snapshots, isSnapshot),
    quotes: strictArray(value.quotes, isQuote),
    tradeFills:
      value.tradeFills === undefined ? [] : strictArray(value.tradeFills, isTradeFill),
    plannerConfig: optionalPlannerConfig(value.plannerConfig),
    preferences: {
      goldBasis: preferences.goldBasis === 'market' ? 'market' : 'buyBack',
      themeMode:
        preferences.themeMode === 'light' || preferences.themeMode === 'dark'
          ? preferences.themeMode
          : 'system',
      showSurplusInNetWorthChange:
        preferences.showSurplusInNetWorthChange !== false,
    },
  }
}

export function parseEnvelope(text: string): AnyBackupEnvelope {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new BackupError('not-a-backup')
  }
  if (!isRecord(parsed) || parsed.format !== BACKUP_FORMAT) {
    throw new BackupError('not-a-backup')
  }
  if (![1, 2, 3, 4, 5, BACKUP_VERSION].includes(parsed.version as number)) {
    throw new BackupError('unsupported-version')
  }
  if (parsed.encrypted === false) {
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
      encrypted: false,
      data: validateBackupData(parsed.data),
    }
  }
  if (parsed.encrypted !== true) throw new BackupError('not-a-backup')
  const kdf = parsed.kdf
  const cipher = parsed.cipher
  if (
    !isRecord(kdf) ||
    kdf.name !== 'PBKDF2' ||
    kdf.hash !== 'SHA-256' ||
    typeof kdf.iterations !== 'number' ||
    kdf.iterations < 10_000 ||
    kdf.iterations > 2_000_000 ||
    typeof kdf.salt !== 'string' ||
    !isRecord(cipher) ||
    cipher.name !== 'AES-GCM' ||
    typeof cipher.iv !== 'string' ||
    typeof parsed.data !== 'string'
  ) {
    throw new BackupError('invalid-data')
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
    encrypted: true,
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: kdf.iterations,
      salt: kdf.salt,
    },
    cipher: { name: 'AES-GCM', iv: cipher.iv },
    data: parsed.data,
  }
}

export interface DecryptedBackup {
  data: BackupData
  key: CryptoKey | null
  encryption: EncryptionSettings | null
}

export async function encryptBackup(
  data: BackupData,
  password: string,
  at: Date = new Date(),
  iterations: number = DEFAULT_ITERATIONS,
): Promise<string> {
  const salt = randomSalt()
  const key = await deriveKey(password, salt, iterations)
  return encryptBackupWithKey(data, key, { salt, iterations }, at)
}

export async function encryptBackupWithKey(
  data: BackupData,
  key: CryptoKey,
  kdf: Pick<EncryptionSettings, 'salt' | 'iterations'>,
  at: Date = new Date(),
): Promise<string> {
  const { iv, ciphertext } = await encryptText(key, JSON.stringify(data))
  const envelope: EncryptedBackupEnvelope = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: at.toISOString(),
    encrypted: true,
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: kdf.iterations,
      salt: kdf.salt,
    },
    cipher: { name: 'AES-GCM', iv },
    data: ciphertext,
  }
  return serializeEnvelope(envelope)
}

export async function decryptBackup(
  text: string,
  password: string,
): Promise<DecryptedBackup> {
  const envelope = parseEnvelope(text)
  if (!envelope.encrypted) {
    return { data: envelope.data, key: null, encryption: null }
  }
  const key = await deriveKey(password, envelope.kdf.salt, envelope.kdf.iterations)
  let plaintext: string
  try {
    plaintext = await decryptText(key, envelope.cipher.iv, envelope.data)
  } catch {
    throw new BackupError('wrong-password')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(plaintext)
  } catch {
    throw new BackupError('invalid-data')
  }
  return {
    data: validateBackupData(parsed),
    key,
    encryption: {
      salt: envelope.kdf.salt,
      iterations: envelope.kdf.iterations,
      verifier: await createVerifier(key),
    },
  }
}
