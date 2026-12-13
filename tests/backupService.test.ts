import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/lib/download', () => ({ downloadText: vi.fn() }))

import { db } from '../src/db/db'
import {
  BackupError,
  backupFileName,
  encryptBackup,
  parseEnvelope,
  serializeEnvelope,
  buildEnvelope,
} from '../src/domain/backup'
import { deriveKey, randomSalt } from '../src/domain/crypto'
import { emptyGroups } from '../src/domain/netWorth'
import type { AnyBackupEnvelope, Asset, BackupData } from '../src/domain/types'
import { createBackup, inspectBackup, restoreBackup } from '../src/lib/backupService'
import { downloadText } from '../src/lib/download'
import { MockDirectory } from './helpers/mockFolder'

const ITERATIONS = 10_000
const now = new Date('2026-03-31T08:09:10.000Z')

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

const incoming = (name = 'Restored cash'): BackupData => ({
  assets: [asset({ name, value: 42_000_000 })],
  liabilities: [
    {
      id: 'mortgage',
      name: 'Mortgage',
      term: 'longTerm',
      amount: 12_000_000,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    },
  ],
  activities: [],
  snapshots: [],
  quotes: [],
  tradeFills: [],
  portfolioPlans: [],
  portfolioBaselines: [],
  portfolioScenarios: [],
  preferences: { goldBasis: 'market', themeMode: 'dark' },
})

const errorCode = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise
  } catch (error) {
    if (error instanceof BackupError) return error.code
    throw error
  }
  throw new Error('expected a BackupError')
}

beforeEach(async () => {
  vi.clearAllMocks()
  await db.delete()
  await db.open()
})

describe('createBackup', () => {
  it('refuses to back up an empty database', async () => {
    await expect(
      createBackup({ key: null, encryption: null, folder: null, now }),
    ).rejects.toMatchObject({ code: 'empty-database' })
  })

  it('downloads an unencrypted backup', async () => {
    await db.assets.put(asset())
    const result = await createBackup({ key: null, encryption: null, folder: null, now })

    expect(result.destination).toBe('download')
    expect(result.encrypted).toBe(false)
    expect(result.name).toBe(backupFileName(now))
    expect(downloadText).toHaveBeenCalledTimes(1)
    const [name, text] = vi.mocked(downloadText).mock.calls[0] ?? []
    expect(name).toBe(result.name)
    expect(parseEnvelope(String(text)).encrypted).toBe(false)
  })

  it('backs up a database containing only liabilities', async () => {
    await db.liabilities.put(incoming().liabilities[0]!)
    await expect(
      createBackup({ key: null, encryption: null, folder: null, now }),
    ).resolves.toMatchObject({ destination: 'download' })
  })

  it('writes into the chosen folder', async () => {
    await db.assets.put(asset())
    const folder = new MockDirectory()
    const result = await createBackup({
      key: null,
      encryption: null,
      folder: folder.asHandle(),
      now,
    })

    expect(result.destination).toBe('folder')
    expect(folder.files.has(result.name)).toBe(true)
    expect(downloadText).not.toHaveBeenCalled()
  })

  it('records the last backup time', async () => {
    await db.assets.put(asset())
    await createBackup({ key: null, encryption: null, folder: null, now })
    expect((await db.settings.get('app'))?.lastBackupAt).toBe(now.toISOString())
  })

  it('creates a pinned snapshot backup', async () => {
    await db.assets.put(asset())
    const result = await createBackup({
      tag: 'snapshot-manual',
      key: null,
      encryption: null,
      folder: null,
      now,
    })
    expect(result.name).toContain('-snapshot-manual')
  })

  it('encrypts when encryption is enabled', async () => {
    await db.assets.put(asset({ name: 'Secret' }))
    const salt = randomSalt()
    const key = await deriveKey('password', salt, ITERATIONS)
    const result = await createBackup({
      key,
      encryption: { salt, iterations: ITERATIONS, verifier: 'iv.ciphertext' },
      folder: null,
      now,
    })

    expect(result.encrypted).toBe(true)
    expect(result.name).toBe(backupFileName(now, { encrypted: true }))
    const [, text] = vi.mocked(downloadText).mock.calls[0] ?? []
    expect(String(text)).not.toContain('Secret')
    expect(parseEnvelope(String(text)).encrypted).toBe(true)
  })
})

describe('inspectBackup', () => {
  it('reports an unencrypted backup', () => {
    const text = serializeEnvelope(buildEnvelope(incoming(), now))
    expect(inspectBackup(text)).toEqual({ encrypted: false, exportedAt: now.toISOString() })
  })

  it('reports an encrypted backup', async () => {
    const text = await encryptBackup(incoming(), 'password', now, ITERATIONS)
    expect(inspectBackup(text).encrypted).toBe(true)
  })
})

describe('restoreBackup', () => {
  it('restores into an empty database without a safety copy', async () => {
    const text = serializeEnvelope(buildEnvelope(incoming(), now))
    const result = await restoreBackup({ text, folder: null, key: null, encryption: null, now })

    expect(result.safetyName).toBeNull()
    expect(result.counts.assets).toBe(1)
    expect((await db.assets.toArray())[0]?.name).toBe('Restored cash')
    expect(downloadText).not.toHaveBeenCalled()
  })

  it('restores stock trade fills with their linked holdings', async () => {
    const stock: Asset = {
      ...asset({ name: 'FPT', group: 'stocks', value: 1_000 }),
      quantity: 1,
      unit: 'share',
      unitPrice: 1_000,
      buyPrice: 1_000,
      buyTotal: 1_000,
      priceKind: 'stock',
      symbol: 'FPT',
      sector: 'Technology',
    }
    const data: BackupData = {
      ...incoming(),
      assets: [stock],
      tradeFills: [
        {
          id: 'fill-1',
          assetId: stock.id,
          symbol: 'FPT',
          date: '2026-03-30',
          side: 'buy',
          quantity: 1,
          price: 1_000,
          grossAmount: 1_000,
          fees: 0,
          taxes: 0,
          positionQuantityAfter: 1,
          positionCostAfter: 1_000,
          createdAt: now.toISOString(),
        },
      ],
    }
    const text = serializeEnvelope(buildEnvelope(data, now))
    const result = await restoreBackup({ text, folder: null, key: null, encryption: null, now })

    expect(result.counts.tradeFills).toBe(1)
    expect((await db.tradeFills.toArray())[0]?.assetId).toBe(stock.id)
    expect((await db.assets.get(stock.id))?.sector).toBe('Technology')
  })

  it('writes a pre-restore safety backup first', async () => {
    await db.assets.put(asset({ name: 'Existing' }))
    const text = serializeEnvelope(buildEnvelope(incoming(), now))
    const result = await restoreBackup({ text, folder: null, key: null, encryption: null, now })

    expect(result.safetyName).toContain('-pre-restore')
    expect(downloadText).toHaveBeenCalledTimes(1)
    expect((await db.assets.toArray())[0]?.name).toBe('Restored cash')
  })

  it('applies backup preferences and completes onboarding', async () => {
    const text = serializeEnvelope(buildEnvelope(incoming(), now))
    await restoreBackup({ text, folder: null, key: null, encryption: null, now })
    const settings = await db.settings.get('app')
    expect(settings?.goldBasis).toBe('market')
    expect(settings?.themeMode).toBe('dark')
    expect(settings?.onboardingComplete).toBe(true)
    expect(settings?.lastRestoreAt).toBe(now.toISOString())
  })

  it('restores an encrypted backup and adopts its encryption', async () => {
    await db.assets.put(asset({ name: 'Existing' }))
    const text = await encryptBackup(incoming(), 'backup-password', now, ITERATIONS)
    const result = await restoreBackup({
      text,
      password: 'backup-password',
      folder: null,
      key: null,
      encryption: null,
      now,
    })

    expect(result.encrypted).toBe(true)
    expect(result.adoptedEncryption).toBe(true)
    const settings = await db.settings.get('app')
    expect(settings?.encryption?.iterations).toBe(ITERATIONS)
    expect(settings?.encryption?.verifier).toContain('.')
    expect((await db.assets.toArray())[0]?.name).toBe('Restored cash')
  })

  it('requires the password of an encrypted backup', async () => {
    const text = await encryptBackup(incoming(), 'backup-password', now, ITERATIONS)
    expect(
      await errorCode(restoreBackup({ text, folder: null, key: null, encryption: null, now })),
    ).toBe('password-required')
  })

  it('rejects a wrong backup password', async () => {
    const text = await encryptBackup(incoming(), 'backup-password', now, ITERATIONS)
    expect(
      await errorCode(
        restoreBackup({
          text,
          password: 'wrong',
          folder: null,
          key: null,
          encryption: null,
          now,
        }),
      ),
    ).toBe('wrong-password')
  })

  it('keeps the current encryption when restoring a plain backup', async () => {
    const encryption = {
      salt: randomSalt(),
      iterations: ITERATIONS,
      verifier: 'iv.ciphertext',
    }
    await db.settings.put({
      id: 'app',
      goldBasis: 'buyBack',
      themeMode: 'system',
      onboardingComplete: true,
      encryption,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })

    const text = serializeEnvelope(buildEnvelope(incoming(), now))
    const result = await restoreBackup({ text, folder: null, key: null, encryption, now })
    expect(result.adoptedEncryption).toBe(false)
    expect((await db.settings.get('app'))?.encryption).toEqual(encryption)
  })

  it('writes the safety copy into the backup folder', async () => {
    await db.assets.put(asset({ name: 'Existing' }))
    const folder = new MockDirectory()
    const text = serializeEnvelope(buildEnvelope(incoming(), now))
    const result = await restoreBackup({
      text,
      folder: folder.asHandle(),
      key: null,
      encryption: null,
      now,
    })

    expect(result.safetyName).toBeTruthy()
    expect(folder.files.has(String(result.safetyName))).toBe(true)
    expect(downloadText).not.toHaveBeenCalled()
  })
})

describe('round trip', () => {
  it('restores exactly what was backed up', async () => {
    const original = asset({ name: 'Wallet', value: 7_000_000 })
    await db.assets.put(original)
    await db.liabilities.put(incoming().liabilities[0]!)
    await db.settings.put({
      id: 'app',
      goldBasis: 'buyBack',
      themeMode: 'system',
      onboardingComplete: true,
      encryption: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    await createBackup({ key: null, encryption: null, folder: null, now })
    const [, text] = vi.mocked(downloadText).mock.calls[0] ?? []

    await db.assets.clear()
    const result = await restoreBackup({
      text: String(text),
      folder: null,
      key: null,
      encryption: null,
      now,
    })

    const restored = await db.assets.toArray()
    expect(restored).toHaveLength(1)
    expect(restored[0]?.name).toBe('Wallet')
    expect(restored[0]?.value).toBe(7_000_000)
    expect(await db.liabilities.toArray()).toHaveLength(1)
    expect(result.counts.liabilities).toBe(1)
  })

  it('keeps snapshots intact', async () => {
    const data: BackupData = {
      ...incoming(),
      snapshots: [
        {
          id: 's1',
          period: '2026-Q1',
          groups: { ...emptyGroups(), cash: 42_000_000 },
          total: 42_000_000,
          origin: 'manual',
          createdAt: now.toISOString(),
        },
      ],
    }
    const text = serializeEnvelope(buildEnvelope(data, now))
    const result = await restoreBackup({ text, folder: null, key: null, encryption: null, now })
    expect(result.counts.snapshots).toBe(1)
    expect((await db.snapshots.toArray())[0]?.period).toBe('2026-Q1')
  })

  it('restores planner records and reports their counts', async () => {
    const data: BackupData = {
      ...incoming(),
      portfolioPlans: [
        {
          id: 'plan-1',
          name: 'Restored plan',
          status: 'active',
          baseCurrency: 'VND',
          objective: {
            targetNav: 1_000_000,
            targetDate: '2036-01-01',
            targetType: 'nominal',
            inflationRate: 0,
            monthlyContribution: 0,
            contributionGrowthRate: 0,
            contributionTiming: 'end_of_month',
          },
          riskProfile: {
            profile: 'moderate',
            targetAnnualVolatility: 0.15,
            maximumDrawdownTolerance: 0.2,
            minimumLiquidAllocation: 0.1,
            capitalPreservation: 'medium',
          },
          baselineId: 'baseline-1',
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        },
      ],
      portfolioBaselines: [
        {
          id: 'baseline-1',
          planId: 'plan-1',
          capturedAt: now.toISOString(),
          source: 'live_assets',
          assets: [],
          liabilities: [],
          totals: {
            totalAssets: 0,
            totalLiabilities: 0,
            totalNav: 0,
            investableAssetValue: 0,
            nonInvestableAssetValue: 0,
            liquidAssetValue: 0,
          },
        },
      ],
      portfolioScenarios: [],
    }
    const text = serializeEnvelope(buildEnvelope(data, now))
    const result = await restoreBackup({ text, folder: null, key: null, encryption: null, now })
    expect(result.counts.portfolioPlans).toBe(1)
    expect(result.counts.portfolioBaselines).toBe(1)
    expect(await db.portfolioPlans.count()).toBe(1)
    expect((await db.portfolioPlans.toArray())[0]?.name).toBe('Restored plan')
  })

  it('restores a version 3 backup with empty planner tables', async () => {
    await db.assets.put(asset())
    await db.portfolioPlans.put({
      id: 'old-plan',
      name: 'Old',
      status: 'active',
      baseCurrency: 'VND',
      objective: {
        targetNav: 1,
        targetDate: '2030-01-01',
        targetType: 'nominal',
        inflationRate: 0,
        monthlyContribution: 0,
        contributionGrowthRate: 0,
        contributionTiming: 'end_of_month',
      },
      riskProfile: {
        profile: 'moderate',
        targetAnnualVolatility: 0.15,
        maximumDrawdownTolerance: 0.2,
        minimumLiquidAllocation: 0.1,
        capitalPreservation: 'medium',
      },
      baselineId: 'old-baseline',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    })

    const legacy = { ...incoming() } as Record<string, unknown>
    delete legacy.portfolioPlans
    delete legacy.portfolioBaselines
    delete legacy.portfolioScenarios
    const text = serializeEnvelope({
      ...buildEnvelope(incoming(), now),
      version: 3,
      data: legacy,
    } as unknown as AnyBackupEnvelope)
    const result = await restoreBackup({ text, folder: null, key: null, encryption: null, now })
    expect(result.counts.portfolioPlans).toBe(0)
    expect(await db.portfolioPlans.count()).toBe(0)
  })
})
