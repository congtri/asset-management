import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildEnvelope, serializeEnvelope } from '../src/domain/backup'
import type { BackupData } from '../src/domain/types'
import { GoogleDriveService } from '../src/services/google-drive/google-drive-service'
import { GoogleDriveError } from '../src/services/google-drive/errors'
import { FakeDrive, FakeDriveStore, FakeGoogleAuth } from './helpers/fakeDrive'

const NOW = new Date('2026-03-31T08:09:10.000Z')

function backupData(): BackupData {
  return {
    assets: [],
    liabilities: [],
    activities: [],
    snapshots: [],
    quotes: [],
    tradeFills: [],
    preferences: { goldBasis: 'buyBack', themeMode: 'system' },
  }
}

function backupText(at = NOW): string {
  return serializeEnvelope(buildEnvelope(backupData(), at))
}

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

function folderId(service: GoogleDriveService): Promise<string | null> {
  return service.getConfig().then((config) => config?.backupFolderId ?? null)
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('GoogleDriveService connection', () => {
  it('connects, creates folders, and stores only metadata', async () => {
    const { service, drive, store, auth } = setup()
    const config = await service.connect()

    expect(auth.connectCalls).toBe(1)
    expect(config).toMatchObject({
      provider: 'google-drive',
      connected: true,
      accountEmail: 'user@gmail.com',
      rootFolderName: 'Asset Ledger',
      retentionLimit: 0,
      lastBackupAt: null,
      lastSyncAt: NOW.toISOString(),
      connectedAt: NOW.toISOString(),
    })
    expect(config.rootFolderId).toBeTruthy()
    expect(config.backupFolderId).toBeTruthy()
    expect(config.exportFolderId).toBeTruthy()
    expect(store.config).toEqual(config)
    expect(JSON.stringify(store.config)).not.toContain('access-token')
    expect(drive.countCalls('createFolder')).toBe(3)
  })

  it('reuses the folder tree when reconnecting without creating duplicates', async () => {
    const { service, drive } = setup()
    const first = await service.connect()
    const second = await service.connect()

    expect(second.rootFolderId).toBe(first.rootFolderId)
    expect(second.backupFolderId).toBe(first.backupFolderId)
    expect(second.exportFolderId).toBe(first.exportFolderId)
    expect(second.connectedAt).toBe(first.connectedAt)
    expect(drive.countCalls('createFolder')).toBe(3)
  })

  it('does not save configuration when sign-in is cancelled', async () => {
    const { service, store, auth } = setup()
    auth.connectError = new GoogleDriveError('auth-cancelled')

    await expect(service.connect()).rejects.toMatchObject({ code: 'auth-cancelled' })
    expect(store.config).toBeNull()
  })

  it('rejects connection when the client ID is missing', async () => {
    const { service, auth, store } = setup()
    auth.configured = false

    await expect(service.connect()).rejects.toMatchObject({ code: 'not-configured' })
    expect(store.config).toBeNull()
  })

  it('reports a required reauthentication instead of touching Drive', async () => {
    const { service, auth, drive } = setup()
    await service.connect()
    auth.tokenError = new GoogleDriveError('auth-required')
    const callsBefore = drive.calls.length

    await expect(service.listBackups()).rejects.toMatchObject({ code: 'auth-required' })
    expect(drive.calls.length).toBe(callsBefore)
  })
})

describe('GoogleDriveService backups', () => {
  it('uploads a backup into the app backup folder and records timestamps', async () => {
    const { service, drive } = setup()
    await service.connect()
    const backupsFolder = await folderId(service)
    const name = 'asset-backup-2026-03-31T080910.json'

    const result = await service.uploadBackup({ name, text: backupText(), at: NOW })

    expect(result.file).toMatchObject({ name, encrypted: false, pinned: false })
    const stored = drive.files.get(result.file.id)
    expect(stored?.parents).toEqual([backupsFolder])
    expect(stored?.content).toBe(backupText())
    expect(result.config.lastBackupAt).toBe(NOW.toISOString())
    expect(result.config.lastSyncAt).toBe(NOW.toISOString())
  })

  it('rejects invalid names and invalid backup content before uploading', async () => {
    const { service, drive } = setup()
    await service.connect()

    await expect(
      service.uploadBackup({ name: 'invoice.json', text: backupText() }),
    ).rejects.toMatchObject({ code: 'invalid-backup' })
    await expect(
      service.uploadBackup({
        name: 'asset-backup-2026-03-31T080910.json',
        text: '{"not":"a backup"}',
      }),
    ).rejects.toMatchObject({ code: 'invalid-backup' })
    expect(drive.countCalls('uploadFile')).toBe(0)
  })

  it('lists only app backup files from the backup folder, newest first', async () => {
    const { service, drive } = setup()
    await service.connect()
    const backupsFolder = (await folderId(service)) ?? ''
    drive.seedFile({
      name: 'asset-backup-2026-01-01T000000.json',
      parentId: backupsFolder,
      content: backupText(),
      modifiedTime: '2026-01-01T00:00:00.000Z',
    })
    drive.seedFile({
      name: 'asset-backup-2026-02-01T000000.enc.json',
      parentId: backupsFolder,
      content: backupText(),
      modifiedTime: '2026-02-01T00:00:00.000Z',
    })
    drive.seedFile({ name: 'notes.txt', parentId: backupsFolder, content: 'x' })
    drive.seedFile({
      name: 'asset-backup-2026-03-01T000000.json',
      parentId: 'elsewhere',
      content: backupText(),
    })

    const files = await service.listBackups()
    expect(files.map((file) => file.name)).toEqual([
      'asset-backup-2026-02-01T000000.enc.json',
      'asset-backup-2026-01-01T000000.json',
    ])
    expect(files[0]?.encrypted).toBe(true)
  })

  it('downloads a backup and refuses file IDs outside the backup folder', async () => {
    const { service, drive } = setup()
    await service.connect()
    const backupsFolder = (await folderId(service)) ?? ''
    const managed = drive.seedFile({
      name: 'asset-backup-2026-03-31T080910.json',
      parentId: backupsFolder,
      content: backupText(),
    })
    const outside = drive.seedFile({
      name: 'asset-backup-2026-03-30T080910.json',
      parentId: 'root',
      content: backupText(),
    })
    const unrelated = drive.seedFile({
      name: 'notes.json',
      parentId: backupsFolder,
      content: backupText(),
    })

    await expect(service.downloadBackup(managed.id)).resolves.toBe(backupText())
    await expect(service.downloadBackup(outside.id)).rejects.toMatchObject({
      code: 'file-not-found',
    })
    await expect(service.downloadBackup(unrelated.id)).rejects.toMatchObject({
      code: 'file-not-found',
    })
    await expect(service.downloadBackup('')).rejects.toMatchObject({
      code: 'file-not-found',
    })
  })

  it('deletes only managed backups', async () => {
    const { service, drive } = setup()
    await service.connect()
    const backupsFolder = (await folderId(service)) ?? ''
    const managed = drive.seedFile({
      name: 'asset-backup-2026-03-31T080910.json',
      parentId: backupsFolder,
      content: backupText(),
    })
    const outside = drive.seedFile({
      name: 'asset-backup-2026-03-30T080910.json',
      parentId: 'root',
      content: backupText(),
    })

    await service.deleteBackup(managed.id)
    expect(drive.files.has(managed.id)).toBe(false)

    await expect(service.deleteBackup(outside.id)).rejects.toMatchObject({
      code: 'file-not-found',
    })
    expect(drive.files.has(outside.id)).toBe(true)
  })

  it('disconnects locally without deleting cloud backups', async () => {
    const { service, drive, store, auth } = setup()
    await service.connect()
    const backupsFolder = (await folderId(service)) ?? ''
    const file = drive.seedFile({
      name: 'asset-backup-2026-03-31T080910.json',
      parentId: backupsFolder,
      content: backupText(),
    })

    await service.disconnect()

    expect(auth.disconnected).toBe(true)
    expect(store.config).toBeNull()
    expect(drive.files.has(file.id)).toBe(true)
    expect(drive.countCalls('deleteFile')).toBe(0)
  })
})

describe('GoogleDriveService resilience', () => {
  it('rejects cloud operations while offline without calling Drive', async () => {
    const { service, drive, store } = setup()
    await service.connect()
    const callsBefore = drive.calls.length
    vi.stubGlobal('navigator', { onLine: false })

    await expect(service.listBackups()).rejects.toMatchObject({ code: 'offline' })
    await expect(
      service.uploadBackup({
        name: 'asset-backup-2026-03-31T080910.json',
        text: backupText(),
      }),
    ).rejects.toMatchObject({ code: 'offline' })
    expect(drive.calls.length).toBe(callsBefore)
    expect(store.config).not.toBeNull()
  })

  it('recreates a missing backup folder on the next operation', async () => {
    const { service, drive, store } = setup()
    await service.connect()
    const original = await folderId(service)
    expect(original).toBeTruthy()
    drive.files.delete(original ?? '')

    const result = await service.uploadBackup({
      name: 'asset-backup-2026-03-31T080910.json',
      text: backupText(),
      at: NOW,
    })

    const nextConfig = store.config
    expect(nextConfig?.backupFolderId).toBeTruthy()
    expect(nextConfig?.backupFolderId).not.toBe(original)
    expect(drive.files.get(result.file.id)?.parents).toEqual([nextConfig?.backupFolderId])
  })

  it('creates a new app folder if the whole tree is missing', async () => {
    const { service, drive } = setup()
    const first = await service.connect()
    drive.files.clear()

    const second = await service.connect()
    expect(second.rootFolderId).not.toBe(first.rootFolderId)
    expect(second.backupFolderId).not.toBe(first.backupFolderId)
    expect(drive.countCalls('createFolder')).toBe(6)
  })

  it('applies configured retention after upload and keeps pinned backups', async () => {
    const { service, drive } = setup()
    await service.connect()
    const backupsFolder = (await folderId(service)) ?? ''
    const pinned = drive.seedFile({
      name: 'asset-backup-2026-01-01T000000-snapshot-trip.json',
      parentId: backupsFolder,
      content: backupText(),
      modifiedTime: '2026-01-01T00:00:00.000Z',
    })
    drive.seedFile({
      name: 'asset-backup-2026-01-02T000000.json',
      parentId: backupsFolder,
      content: backupText(),
      modifiedTime: '2026-01-02T00:00:00.000Z',
    })
    drive.seedFile({
      name: 'asset-backup-2026-01-03T000000.json',
      parentId: backupsFolder,
      content: backupText(),
      modifiedTime: '2026-01-03T00:00:00.000Z',
    })
    await service.setRetentionLimit(2)

    const result = await service.uploadBackup({
      name: 'asset-backup-2026-03-31T080910.json',
      text: backupText(),
      at: NOW,
    })

    expect(result.pruned).toEqual(['asset-backup-2026-01-02T000000.json'])
    expect(drive.files.has(pinned.id)).toBe(true)
    const names = [...drive.files.values()].map((file) => file.name)
    expect(names).toContain('asset-backup-2026-01-01T000000-snapshot-trip.json')
    expect(names).toContain('asset-backup-2026-03-31T080910.json')
  })

  it('keeps the upload successful when retention cleanup is throttled', async () => {
    const { service, drive } = setup()
    await service.connect()
    const backupsFolder = (await folderId(service)) ?? ''
    drive.seedFile({
      name: 'asset-backup-2026-01-02T000000.json',
      parentId: backupsFolder,
      content: backupText(),
    })
    await service.setRetentionLimit(1)
    drive.failures.set('deleteFile', new GoogleDriveError('rate-limited'))

    const result = await service.uploadBackup({
      name: 'asset-backup-2026-03-31T080910.json',
      text: backupText(),
      at: NOW,
    })

    expect(result.pruned).toEqual([])
    expect(result.config.lastBackupAt).toBe(NOW.toISOString())
    expect(drive.files.has(result.file.id)).toBe(true)
  })

  it('keeps all backups when retention is zero and validates limits', async () => {    const { service, drive } = setup()
    await service.connect()
    const backupsFolder = (await folderId(service)) ?? ''
    for (const stamp of ['2026-01-01', '2026-01-02', '2026-01-03']) {
      drive.seedFile({
        name: `asset-backup-${stamp}T000000.json`,
        parentId: backupsFolder,
        content: backupText(),
      })
    }

    await expect(service.applyRetention()).resolves.toEqual([])
    await expect(service.setRetentionLimit(-1)).rejects.toBeInstanceOf(GoogleDriveError)
    await expect(service.setRetentionLimit(1.5)).rejects.toBeInstanceOf(GoogleDriveError)
    expect(drive.countCalls('deleteFile')).toBe(0)
  })

  it('cannot operate before connecting', async () => {
    const { service, drive } = setup()
    await expect(service.listBackups()).rejects.toMatchObject({ code: 'not-connected' })
    await expect(
      service.uploadBackup({
        name: 'asset-backup-2026-03-31T080910.json',
        text: backupText(),
      }),
    ).rejects.toMatchObject({ code: 'not-connected' })
    expect(drive.countCalls('listFiles')).toBe(0)
  })
})
