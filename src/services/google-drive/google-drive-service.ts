import { isBackupFileName, parseEnvelope } from '../../domain/backup'
import type { GoogleDriveConfigRecord } from '../../domain/types'
import { DriveApi, type DriveApiClient } from './api/drive-api'
import {
  createGoogleAuth,
  type GoogleAuthLike,
} from './auth/google-auth'
import { getGoogleDriveClientConfig } from './config'
import { GoogleDriveError } from './errors'
import {
  DriveBackupManager,
  type RemoteBackupFile,
} from './storage/drive-backup-manager'
import { driveConfigStore, type GoogleDriveConfigStore } from './storage/drive-config-store'
import { DriveFolderManager } from './storage/drive-folder-manager'

export interface GoogleDriveServiceOptions {
  auth?: GoogleAuthLike
  api?: DriveApiClient
  store?: GoogleDriveConfigStore
  now?: () => Date
  appFolderName?: string
}

export interface GoogleDriveUploadInput {
  name: string
  text: string
  /** Creation time of the backup content, used for metadata only. */
  at?: Date
}

export interface GoogleDriveUploadResult {
  file: RemoteBackupFile
  pruned: string[]
  config: GoogleDriveConfigRecord
}

interface DriveSession {
  config: GoogleDriveConfigRecord
  backups: DriveBackupManager
}

const MAX_RETENTION = 365

/**
 * Public interface for the app. Components only see connection metadata,
 * remote backup metadata, and user-friendly errors.
 */
export class GoogleDriveService {
  private readonly auth: GoogleAuthLike
  private readonly api: DriveApiClient
  private readonly store: GoogleDriveConfigStore
  private readonly now: () => Date
  private readonly appFolderName: string
  private readonly folderManager: DriveFolderManager

  constructor(options: GoogleDriveServiceOptions = {}) {
    const clientConfig = getGoogleDriveClientConfig()
    this.appFolderName = options.appFolderName ?? clientConfig.appFolderName
    this.auth =
      options.auth ??
      createGoogleAuth({
        clientId: clientConfig.clientId,
        scopes: clientConfig.scopes,
      })
    this.api =
      options.api ??
      new DriveApi({
        getAccessToken: () => this.auth.getAccessToken(),
        invalidateToken: () => this.auth.invalidate(),
      })
    this.store = options.store ?? driveConfigStore
    this.now = options.now ?? (() => new Date())
    this.folderManager = new DriveFolderManager(this.api, this.appFolderName)
  }

  isConfigured(): boolean {
    return this.auth.isConfigured()
  }

  hasSession(): boolean {
    return this.auth.isConnected()
  }

  getConfig(): Promise<GoogleDriveConfigRecord | null> {
    return this.store.load()
  }

  /** Interactive connection: OAuth, folder setup, then persisted metadata. */
  async connect(): Promise<GoogleDriveConfigRecord> {
    this.assertConfigured()
    this.assertOnline()
    const account = await this.auth.connect()
    const existing = await this.store.load()
    const folders = await this.folderManager.ensure(existing ?? {})
    const now = this.now().toISOString()
    return this.store.save({
      id: 'google-drive',
      provider: 'google-drive',
      connected: true,
      accountEmail: account.email ?? existing?.accountEmail ?? null,
      rootFolderName: this.appFolderName,
      rootFolderId: folders.rootFolderId,
      backupFolderId: folders.backupFolderId,
      exportFolderId: folders.exportFolderId,
      retentionLimit: existing?.retentionLimit ?? 0,
      lastBackupAt: existing?.lastBackupAt ?? null,
      lastSyncAt: now,
      connectedAt: existing?.connectedAt ?? now,
      updatedAt: now,
    })
  }

  /**
   * Clears local auth and configuration. Cloud files are intentionally kept,
   * so reconnecting later finds the same folder tree.
   */
  async disconnect(): Promise<void> {
    this.auth.disconnect()
    await this.store.clear()
  }

  async uploadBackup(input: GoogleDriveUploadInput): Promise<GoogleDriveUploadResult> {
    if (typeof input.name !== 'string' || !isBackupFileName(input.name)) {
      throw new GoogleDriveError('invalid-backup', { message: 'Invalid backup file name' })
    }
    if (typeof input.text !== 'string' || input.text.length === 0) {
      throw new GoogleDriveError('invalid-backup', { message: 'Backup content is empty' })
    }
    assertValidBackup(input.text)

    const session = await this.openSession(false)
    const file = await session.backups.upload(input.name, input.text)
    const at = (input.at ?? this.now()).toISOString()
    const now = this.now().toISOString()
    const config = await this.store.save({
      ...session.config,
      lastBackupAt: at,
      lastSyncAt: now,
      updatedAt: now,
    })

    // Retention is best effort: a successful upload stays successful even if
    // cleanup is throttled. The limit is applied again on the next upload.
    let pruned: string[] = []
    if (config.retentionLimit > 0) {
      try {
        pruned = await session.backups.prune(config.retentionLimit)
      } catch {
        pruned = []
      }
    }
    return { file, pruned, config }
  }

  async listBackups(): Promise<RemoteBackupFile[]> {
    const session = await this.openSession(false)
    const files = await session.backups.list()
    const now = this.now().toISOString()
    await this.store.save({
      ...session.config,
      lastSyncAt: now,
      updatedAt: now,
    })
    return files
  }

  async downloadBackup(fileId: string): Promise<string> {
    const session = await this.openSession(false)
    const text = await session.backups.download(fileId)
    assertValidBackup(text)
    return text
  }

  async deleteBackup(fileId: string): Promise<void> {
    const session = await this.openSession(false)
    await session.backups.remove(fileId)
    const now = this.now().toISOString()
    await this.store.save({
      ...session.config,
      lastSyncAt: now,
      updatedAt: now,
    })
  }

  async setRetentionLimit(limit: number): Promise<GoogleDriveConfigRecord> {
    if (!Number.isInteger(limit) || limit < 0 || limit > MAX_RETENTION) {
      throw new GoogleDriveError('unknown', { message: 'Invalid retention limit' })
    }
    const config = await this.store.load()
    if (!config) throw new GoogleDriveError('not-connected')
    const now = this.now().toISOString()
    return this.store.save({
      ...config,
      retentionLimit: limit,
      updatedAt: now,
    })
  }

  /** Explicit retention run; uploads also apply the configured limit. */
  async applyRetention(): Promise<string[]> {
    const session = await this.openSession(false)
    if (session.config.retentionLimit === 0) return []
    const deleted = await session.backups.prune(session.config.retentionLimit)
    const now = this.now().toISOString()
    await this.store.save({
      ...session.config,
      lastSyncAt: now,
      updatedAt: now,
    })
    return deleted
  }

  private async openSession(interactive: boolean): Promise<DriveSession> {
    this.assertConfigured()
    this.assertOnline()
    const config = await this.store.load()
    if (!config || !config.connected) throw new GoogleDriveError('not-connected')

    // Validates or renews the token before any Drive request.
    await this.auth.getAccessToken({ interactive })
    const folders = await this.folderManager.ensure(config)
    const next = folders.changed
      ? await this.store.save({
          ...config,
          rootFolderId: folders.rootFolderId,
          backupFolderId: folders.backupFolderId,
          exportFolderId: folders.exportFolderId,
          updatedAt: this.now().toISOString(),
        })
      : config

    return {
      config: next,
      backups: new DriveBackupManager(this.api, folders.backupFolderId),
    }
  }

  private assertConfigured(): void {
    if (!this.auth.isConfigured()) {
      throw new GoogleDriveError('not-configured', {
        message: 'VITE_GOOGLE_CLIENT_ID is not set',
      })
    }
  }

  private assertOnline(): void {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new GoogleDriveError('offline')
    }
  }
}

function assertValidBackup(text: string): void {
  try {
    parseEnvelope(text)
  } catch (error) {
    throw new GoogleDriveError('invalid-backup', { cause: error })
  }
}

let sharedService: GoogleDriveService | null = null

/** Lazily constructed singleton used by React components. */
export function getGoogleDriveService(): GoogleDriveService {
  if (!sharedService) sharedService = new GoogleDriveService()
  return sharedService
}
