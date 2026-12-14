import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/db/db'
import { deriveKey, randomSalt } from '../src/domain/crypto'
import { backupFileName, parseEnvelope } from '../src/domain/backup'
import type { Asset } from '../src/domain/types'
import { backupToGoogleDrive } from '../src/lib/cloudBackup'
import { restoreBackup } from '../src/lib/backupService'
import { GoogleDriveError } from '../src/services/google-drive/errors'
import { GoogleDriveService } from '../src/services/google-drive/google-drive-service'
import { FakeDrive, FakeDriveStore, FakeGoogleAuth } from './helpers/fakeDrive'

const NOW = new Date('2026-03-31T08:09:10.000Z')
const ITERATIONS = 10_000

const asset = (overrides: Partial<Asset> = {}): Asset => ({
  id: 'cash-1',
  name: 'Cash',
  group: 'cash',
  value: 150_000_000,
  archived: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

function setup() {
  const drive = new FakeDrive()
  const store = new FakeDriveStore()
  const auth = new FakeGoogleAuth()
  const service = new GoogleDriveService({
    auth,
    api: drive,
    store,
    now: () => NOW,
    appFolderName: 'Asset Ledger',
  })
  return { service, drive, store, auth }
}

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('backupToGoogleDrive', () => {
  it('uploads the existing backup envelope and records the backup time', async () => {
    await db.assets.put(asset())
    const { service, drive } = setup()
    await service.connect()

    const result = await backupToGoogleDrive(service, {
      key: null,
      encryption: null,
      now: NOW,
    })

    expect(result.name).toBe(backupFileName(NOW))
    expect(result.encrypted).toBe(false)
    expect(result.at).toBe(NOW.toISOString())

    const stored = drive.files.get(result.file.id)
    expect(stored?.name).toBe(result.name)
    const envelope = parseEnvelope(stored?.content ?? '')
    expect(envelope.encrypted).toBe(false)
    if (!envelope.encrypted) {
      expect(envelope.data.assets[0]?.name).toBe('Cash')
    }
    expect((await db.settings.get('app'))?.lastBackupAt).toBe(NOW.toISOString())
    expect(result.config.lastBackupAt).toBe(NOW.toISOString())
  })

  it('reuses the app encryption settings without exposing plaintext', async () => {
    await db.assets.put(asset({ name: 'Secret account' }))
    const salt = randomSalt()
    const key = await deriveKey('password', salt, ITERATIONS)
    const { service, drive } = setup()
    await service.connect()

    const result = await backupToGoogleDrive(service, {
      key,
      encryption: { salt, iterations: ITERATIONS, verifier: 'verifier' },
      now: NOW,
    })

    expect(result.encrypted).toBe(true)
    const content = drive.files.get(result.file.id)?.content ?? ''
    expect(content).not.toContain('Secret account')
    expect(parseEnvelope(content).encrypted).toBe(true)
  })

  it('does not upload from an empty database', async () => {
    const { service, drive } = setup()
    await service.connect()

    await expect(
      backupToGoogleDrive(service, { key: null, encryption: null, now: NOW }),
    ).rejects.toMatchObject({ code: 'empty-database' })
    expect(drive.countCalls('uploadFile')).toBe(0)
    expect((await db.settings.get('app'))?.lastBackupAt).toBeUndefined()
  })

  it('keeps the local backup timestamp unchanged when the upload fails', async () => {
    await db.assets.put(asset())
    const { service, drive } = setup()
    await service.connect()
    drive.failures.set('uploadFile', new GoogleDriveError('api-unavailable'))

    await expect(
      backupToGoogleDrive(service, { key: null, encryption: null, now: NOW }),
    ).rejects.toMatchObject({ code: 'api-unavailable' })

    expect((await db.settings.get('app'))?.lastBackupAt).toBeUndefined()
  })

  it('supports download, validation, and restore of a remote backup', async () => {
    await db.assets.put(asset({ name: 'Remote cash' }))
    const { service } = setup()
    await service.connect()
    const result = await backupToGoogleDrive(service, {
      key: null,
      encryption: null,
      now: NOW,
    })

    const text = await service.downloadBackup(result.file.id)
    await db.assets.clear()

    const restored = await restoreBackup({
      text,
      folder: null,
      key: null,
      encryption: null,
      now: NOW,
    })

    expect(restored.counts.assets).toBe(1)
    expect((await db.assets.toArray())[0]?.name).toBe('Remote cash')
  })

  it('rejects a remote file whose content is not a valid backup', async () => {
    const { service, drive, store } = setup()
    await service.connect()
    const backupsFolder = store.config?.backupFolderId ?? ''
    const corrupted = drive.seedFile({
      name: 'asset-backup-2026-03-31T080910.json',
      parentId: backupsFolder,
      content: '{"broken":true}',
    })

    await expect(service.downloadBackup(corrupted.id)).rejects.toMatchObject({
      code: 'invalid-backup',
    })
  })
})
