import { describe, expect, it } from 'vitest'
import {
  BackupError,
  backupFileName,
  backupStamp,
  backupStampOf,
  buildEnvelope,
  decryptBackup,
  encryptBackup,
  encryptBackupWithKey,
  isBackupFileName,
  isEncryptedBackupName,
  isPinnedBackup,
  parseEnvelope,
  selectPrunable,
  serializeEnvelope,
  slugifyTag,
  validateBackupData,
} from '../src/domain/backup'
import { deriveKey, randomSalt } from '../src/domain/crypto'
import { emptyGroups } from '../src/domain/netWorth'
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  type BackupData,
  type PlannerConfig,
  type Quote,
} from '../src/domain/types'

const ITERATIONS = 10_000

const quote: Quote = {
  id: 'gold:SJC',
  kind: 'gold',
  symbol: 'SJC',
  market: 90_000_000,
  buyBack: 88_380_000,
  currency: 'VND',
  source: 'dummy',
  fetchedAt: '2026-01-01T00:00:00.000Z',
}

const data: BackupData = {
  assets: [
    {
      id: 'a1',
      name: 'Salary account',
      group: 'cash',
      value: 50_000_000,
      archived: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  liabilities: [
    {
      id: 'l1',
      name: 'Mortgage',
      term: 'longTerm',
      amount: 10_000_000,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  activities: [
    {
      id: 't1',
      date: '2026-01-15',
      type: 'income',
      amount: 20_000_000,
      createdAt: '2026-01-15T00:00:00.000Z',
    },
  ],
  snapshots: [
    {
      id: 's1',
      period: '2026-Q1',
      groups: { ...emptyGroups(), cash: 50_000_000 },
      total: 50_000_000,
      origin: 'manual',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  quotes: [quote],
  tradeFills: [],
  preferences: { goldBasis: 'buyBack', themeMode: 'system' },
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

const at = new Date('2026-03-31T08:09:10.000Z')
const errorCode = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise
  } catch (error) {
    if (error instanceof BackupError) return error.code
    throw error
  }
  throw new Error('expected a BackupError')
}

describe('backup file names', () => {
  it('stamps local date and time without separators in the time', () => {
    expect(backupStamp(at)).toMatch(/^2026-03-31T\d{6}$/)
  })

  it('builds a plain name', () => {
    expect(backupFileName(at)).toMatch(/^asset-backup-2026-03-31T\d{6}\.json$/)
  })

  it('adds a slugified tag', () => {
    expect(backupFileName(at, { tag: 'Before the trip!' })).toMatch(
      /^asset-backup-2026-03-31T\d{6}-before-the-trip\.json$/,
    )
  })

  it('marks encrypted backups', () => {
    expect(backupFileName(at, { encrypted: true })).toMatch(
      /^asset-backup-2026-03-31T\d{6}\.enc\.json$/,
    )
  })

  it('marks encrypted pinned backups', () => {
    expect(backupFileName(at, { tag: 'snapshot-manual', encrypted: true })).toMatch(
      /^asset-backup-2026-03-31T\d{6}-snapshot-manual\.enc\.json$/,
    )
  })

  it('accepts generated names', () => {
    expect(isBackupFileName(backupFileName(at, { tag: 'x' }))).toBe(true)
    expect(isBackupFileName('notes.json')).toBe(false)
    expect(isBackupFileName('asset-backup-2026-03-31.json')).toBe(false)
    expect(isBackupFileName('asset-backup-2026-03-31T080910.zip')).toBe(false)
  })

  it('extracts the stamp', () => {
    expect(backupStampOf(backupFileName(at))).toBe(backupStamp(at))
    expect(backupStampOf('nope.json')).toBeNull()
  })

  it('detects pinned backups', () => {
    expect(isPinnedBackup('asset-backup-2026-03-31T080910-snapshot-manual.json')).toBe(true)
    expect(isPinnedBackup('asset-backup-2026-03-31T080910-pre-restore.json')).toBe(true)
    expect(isPinnedBackup('asset-backup-2026-03-31T080910.json')).toBe(false)
  })

  it('detects encrypted names', () => {
    expect(isEncryptedBackupName('x.enc.json')).toBe(true)
    expect(isEncryptedBackupName('x.json')).toBe(false)
  })

  it('slugifies tags', () => {
    expect(slugifyTag('  My Tag  ')).toBe('my-tag')
    expect(slugifyTag('a/b_c')).toBe('a-b-c')
    expect(slugifyTag('***')).toBe('')
    expect(slugifyTag('x'.repeat(60))).toHaveLength(40)
  })
})

describe('pruning', () => {
  const regular = Array.from({ length: 35 }, (_, index) => {
    const hour = String(index).padStart(2, '0')
    return `asset-backup-2026-01-01T${hour}0000.json`
  })

  it('keeps the newest regular backups', () => {
    const prunable = selectPrunable(regular, 30)
    expect(prunable).toHaveLength(5)
    expect(prunable).toContain('asset-backup-2026-01-01T000000.json')
    expect(prunable).not.toContain('asset-backup-2026-01-01T340000.json')
  })

  it('never prunes pinned backups', () => {
    const pinned = [
      'asset-backup-2025-01-01T000000-snapshot-old.json',
      'asset-backup-2025-01-02T000000-pre-restore.json',
    ]
    const prunable = selectPrunable([...regular, ...pinned], 30)
    expect(prunable).toHaveLength(5)
    expect(prunable.some((name) => isPinnedBackup(name))).toBe(false)
  })

  it('ignores files that are not backups', () => {
    expect(selectPrunable([...regular, 'notes.txt', 'photo.png'], 30)).toHaveLength(5)
  })

  it('keeps everything when below the limit', () => {
    expect(selectPrunable(regular.slice(0, 10), 30)).toEqual([])
  })
})

describe('envelopes', () => {
  it('serializes and parses an unencrypted backup', () => {
    const text = serializeEnvelope(buildEnvelope(data, at))
    const parsed = parseEnvelope(text)
    expect(parsed.encrypted).toBe(false)
    expect(parsed.exportedAt).toBe(at.toISOString())
    if (!parsed.encrypted) {
      expect(parsed.data.assets).toHaveLength(1)
      expect(parsed.data.liabilities).toHaveLength(1)
      expect(parsed.data.preferences.goldBasis).toBe('buyBack')
    }
  })

  it('accepts version 1 backups without liabilities', () => {
    const legacyData = JSON.parse(JSON.stringify(data)) as Record<string, unknown>
    delete legacyData.liabilities
    delete legacyData.tradeFills
    const legacy = {
      ...buildEnvelope(data, at),
      version: 1,
      data: legacyData,
    }

    const parsed = parseEnvelope(JSON.stringify(legacy))
    expect(parsed.encrypted).toBe(false)
    if (!parsed.encrypted) {
      expect(parsed.data.liabilities).toEqual([])
      expect(parsed.data.tradeFills).toEqual([])
    }
  })

  it('accepts version 2 backups without trade fills', () => {
    const legacyData = JSON.parse(JSON.stringify(data)) as Record<string, unknown>
    delete legacyData.tradeFills
    const parsed = parseEnvelope(
      JSON.stringify({ ...buildEnvelope(data, at), version: 2, data: legacyData }),
    )
    expect(parsed.encrypted).toBe(false)
    if (!parsed.encrypted) expect(parsed.data.tradeFills).toEqual([])
  })

  it('accepts cash-linked fills and legacy fills without cash fields', () => {
    const fill = {
      id: 'fill-1',
      assetId: 'stock-1',
      symbol: 'FPT',
      date: '2026-01-02',
      side: 'buy',
      quantity: 10,
      price: 1_000,
      grossAmount: 10_000,
      fees: 15,
      taxes: 0,
      createdAt: '2026-01-02T00:00:00.000Z',
      positionQuantityAfter: 10,
      positionCostAfter: 10_015,
    }
    const parsed = validateBackupData({
      ...data,
      tradeFills: [
        { ...fill, cashAssetId: 'cash-1', cashDelta: -10_015 },
        { ...fill, id: 'fill-2' },
      ],
    })

    expect(parsed.tradeFills[0]).toMatchObject({
      cashAssetId: 'cash-1',
      cashDelta: -10_015,
    })
    expect(parsed.tradeFills[1]).not.toHaveProperty('cashAssetId')
  })

  it('rejects malformed json', async () => {
    expect(await errorCode(Promise.resolve().then(() => parseEnvelope('{')))).toBe('not-a-backup')
  })

  it('rejects a foreign format', async () => {
    expect(
      await errorCode(
        Promise.resolve().then(() =>
          parseEnvelope(JSON.stringify({ format: 'other', version: BACKUP_VERSION })),
        ),
      ),
    ).toBe('not-a-backup')
  })

  it('accepts version 3 backups', () => {
    const parsed = parseEnvelope(
      JSON.stringify({ ...buildEnvelope(data, at), version: 3 }),
    )
    expect(parsed.encrypted).toBe(false)
    if (!parsed.encrypted) {
      expect(parsed.version).toBe(BACKUP_VERSION)
      expect(parsed.data.assets).toHaveLength(1)
    }
  })

  it('accepts a version 4 backup', () => {
    const parsed = parseEnvelope(
      JSON.stringify({ ...buildEnvelope(data, at), version: 4 }),
    )
    expect(parsed.encrypted).toBe(false)
    if (!parsed.encrypted) {
      expect(parsed.version).toBe(BACKUP_VERSION)
      expect(parsed.data.assets).toHaveLength(1)
    }
  })

  it('accepts a version 5 backup without planner configuration', () => {
    const parsed = parseEnvelope(
      JSON.stringify({ ...buildEnvelope(data, at), version: 5 }),
    )
    expect(parsed.encrypted).toBe(false)
    if (!parsed.encrypted) {
      expect(parsed.version).toBe(BACKUP_VERSION)
      expect(parsed.data.plannerConfig).toBeUndefined()
    }
  })

  it('round-trips the planner configuration', () => {
    const parsed = parseEnvelope(
      serializeEnvelope(buildEnvelope({ ...data, plannerConfig }, at)),
    )
    expect(parsed.encrypted).toBe(false)
    if (!parsed.encrypted) {
      expect(parsed.data.plannerConfig).toEqual(plannerConfig)
    }
  })

  it('fills missing planner fields from older backups', () => {
    const { other, ...legacyAllocation } = plannerConfig.allocation
    void other
    const { desiredReturn, ...legacyConfig } = plannerConfig
    void desiredReturn
    const legacy = {
      ...legacyConfig,
      allocation: legacyAllocation,
    } as unknown as PlannerConfig
    const parsed = parseEnvelope(
      serializeEnvelope(buildEnvelope({ ...data, plannerConfig: legacy }, at)),
    )
    expect(parsed.encrypted).toBe(false)
    if (!parsed.encrypted) {
      expect(parsed.data.plannerConfig?.allocation.other).toBeCloseTo(0.1, 10)
      expect(parsed.data.plannerConfig?.desiredReturn).toBeNull()
    }
  })

  it('rejects an invalid planner configuration', async () => {
    const broken = {
      ...data,
      plannerConfig: { ...plannerConfig, correlation: 2 },
    }
    expect(
      await errorCode(
        Promise.resolve().then(() =>
          parseEnvelope(serializeEnvelope(buildEnvelope(broken, at))),
        ),
      ),
    ).toBe('invalid-data')
  })

  it('rejects an unsupported version', async () => {
    expect(
      await errorCode(
        Promise.resolve().then(() =>
          parseEnvelope(
            JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION + 1, encrypted: false }),
          ),
        ),
      ),
    ).toBe('unsupported-version')
  })

  it('rejects invalid asset data', async () => {
    const broken = {
      ...buildEnvelope(data, at),
      data: { ...data, assets: [{ ...data.assets[0], group: 'crypto' }] },
    }
    expect(
      await errorCode(Promise.resolve().then(() => parseEnvelope(JSON.stringify(broken)))),
    ).toBe('invalid-data')
  })

  it('rejects missing arrays', async () => {
    const broken = { ...buildEnvelope(data, at), data: { assets: [] } }
    expect(
      await errorCode(Promise.resolve().then(() => parseEnvelope(JSON.stringify(broken)))),
    ).toBe('invalid-data')
  })

  it('normalizes unknown gold basis to buy-back', () => {
    const normalized = validateBackupData({ ...data, preferences: { goldBasis: 'weird' } })
    expect(normalized.preferences.goldBasis).toBe('buyBack')
    expect(normalized.preferences.themeMode).toBe('system')
  })

  it('accepts market gold basis', () => {
    expect(
      validateBackupData({ ...data, preferences: { goldBasis: 'market' } }).preferences.goldBasis,
    ).toBe('market')
  })

  it('accepts a dark theme preference', () => {
    expect(
      validateBackupData({
        ...data,
        preferences: { goldBasis: 'market', themeMode: 'dark' },
      }).preferences.themeMode,
    ).toBe('dark')
  })

  it('accepts exact-date snapshots and rejects invalid calendar dates', () => {
    const datedSnapshot = { ...data.snapshots[0], period: '2026-11-28' }
    expect(
      validateBackupData({ ...data, snapshots: [datedSnapshot] }).snapshots[0]?.period,
    ).toBe('2026-11-28')
    expect(() =>
      validateBackupData({
        ...data,
        snapshots: [{ ...datedSnapshot, period: '2026-02-29' }],
      }),
    ).toThrowError(BackupError)
  })
})

describe('encrypted backups', () => {
  it('round-trips with a password', async () => {
    const text = await encryptBackup(data, 'hunter2hunter2', at, ITERATIONS)
    const parsed = parseEnvelope(text)
    expect(parsed.encrypted).toBe(true)
    if (parsed.encrypted) {
      expect(parsed.kdf.iterations).toBe(ITERATIONS)
      expect(parsed.kdf.salt.length).toBeGreaterThan(0)
      expect(parsed.cipher.iv.length).toBeGreaterThan(0)
      expect(parsed.data).not.toContain('Salary account')
    }

    const decrypted = await decryptBackup(text, 'hunter2hunter2')
    expect(decrypted.data.assets[0]?.name).toBe('Salary account')
    expect(decrypted.key).not.toBeNull()
    expect(decrypted.encryption?.iterations).toBe(ITERATIONS)
    expect(decrypted.encryption?.verifier).toContain('.')
  })

  it('rejects a wrong password', async () => {
    const text = await encryptBackup(data, 'right-password', at, ITERATIONS)
    expect(await errorCode(decryptBackup(text, 'wrong-password'))).toBe('wrong-password')
  })

  it('encrypts with an existing key and salt', async () => {
    const salt = randomSalt()
    const key = await deriveKey('password', salt, ITERATIONS)
    const text = await encryptBackupWithKey(data, key, { salt, iterations: ITERATIONS }, at)
    const parsed = parseEnvelope(text)
    expect(parsed.encrypted).toBe(true)
    if (parsed.encrypted) expect(parsed.kdf.salt).toBe(salt)
    await expect(decryptBackup(text, 'password')).resolves.toBeTruthy()
  })

  it('rejects an encrypted envelope without kdf data', async () => {
    const text = JSON.stringify({
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      encrypted: true,
      data: 'ciphertext',
    })
    expect(await errorCode(Promise.resolve().then(() => parseEnvelope(text)))).toBe('invalid-data')
  })

  it('rejects an encrypted envelope with weak iterations', async () => {
    const text = JSON.stringify({
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      encrypted: true,
      kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 5, salt: 'c2FsdA==' },
      cipher: { name: 'AES-GCM', iv: 'aXY=' },
      data: 'ciphertext',
    })
    expect(await errorCode(Promise.resolve().then(() => parseEnvelope(text)))).toBe('invalid-data')
  })

  it('returns unencrypted data unchanged', async () => {
    const text = serializeEnvelope(buildEnvelope(data, at))
    const decrypted = await decryptBackup(text, 'ignored')
    expect(decrypted.key).toBeNull()
    expect(decrypted.encryption).toBeNull()
    expect(decrypted.data.assets).toHaveLength(1)
  })
})
