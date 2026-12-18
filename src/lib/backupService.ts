import {
  BackupError,
  backupFileName,
  buildEnvelope,
  decryptBackup,
  encryptBackupWithKey,
  parseEnvelope,
  serializeEnvelope,
} from '../domain/backup'
import type { BackupData, EncryptionSettings } from '../domain/types'
import {
  collectBackupData,
  isDatabaseEmpty,
  replaceAllData,
  updateSettings,
} from '../db/db'
import { downloadText } from './download'
import { ensureFolderPermission, pruneBackupFolder, writeBackupFile } from './folder'

export interface BackupOptions {
  tag?: string
  key: CryptoKey | null
  encryption: EncryptionSettings | null
  folder: FileSystemDirectoryHandle | null
  now?: Date
}

export interface BackupResult {
  name: string
  encrypted: boolean
  destination: 'folder' | 'download'
  pruned: string[]
}

export interface BackupContentOptions {
  tag?: string
  key: CryptoKey | null
  encryption: EncryptionSettings | null
  now?: Date
}

export interface PreparedBackup {
  name: string
  text: string
  encrypted: boolean
  at: Date
}

/**
 * Builds the exact backup payload used by every destination. Local folder,
 * download, and Google Drive backups all share this serialization.
 */
export async function prepareBackup(options: BackupContentOptions): Promise<PreparedBackup> {
  if (await isDatabaseEmpty()) throw new BackupError('empty-database')

  const data = await collectBackupData()
  const at = options.now ?? new Date()
  const encrypted = Boolean(options.key && options.encryption)

  const text =
    encrypted && options.key && options.encryption
      ? await encryptBackupWithKey(data, options.key, options.encryption, at)
      : serializeEnvelope(buildEnvelope(data, at))

  return {
    name: backupFileName(at, { tag: options.tag, encrypted }),
    text,
    encrypted,
    at,
  }
}

export async function createBackup(options: BackupOptions): Promise<BackupResult> {
  const prepared = await prepareBackup(options)
  const { name, text, encrypted, at } = prepared
  let finalName = name
  let destination: BackupResult['destination'] = 'download'
  let pruned: string[] = []

  if (options.folder) {
    if (!(await ensureFolderPermission(options.folder))) {
      throw new BackupError('folder-permission')
    }
    finalName = await writeBackupFile(options.folder, name, text)
    pruned = (await pruneBackupFolder(options.folder, 30)).deleted
    destination = 'folder'
  } else {
    downloadText(name, text)
  }

  await updateSettings({ lastBackupAt: at.toISOString() })
  return { name: finalName, encrypted, destination, pruned }
}

export interface RestoreOptions {
  text: string
  password?: string
  folder: FileSystemDirectoryHandle | null
  key: CryptoKey | null
  encryption: EncryptionSettings | null
  now?: Date
}

export interface RestoreResult {
  counts: {
    assets: number
    liabilities: number
    activities: number
    snapshots: number
    quotes: number
    tradeFills: number
  }
  safetyName: string | null
  encrypted: boolean
  adoptedEncryption: boolean
}

/**
 * Restores a backup. A non-empty database is always protected by a pinned
 * `-pre-restore` copy first. An encrypted backup keeps encryption on with its
 * own salt, so the password used to open it becomes the new app password.
 */
export async function restoreBackup(options: RestoreOptions): Promise<RestoreResult> {
  const envelope = parseEnvelope(options.text)
  let data: BackupData
  let adoptedEncryption: EncryptionSettings | null = null

  if (envelope.encrypted) {
    if (!options.password) throw new BackupError('password-required')
    const decrypted = await decryptBackup(options.text, options.password)
    data = decrypted.data
    adoptedEncryption = decrypted.encryption
  } else {
    data = envelope.data
  }

  let safetyName: string | null = null
  if (!(await isDatabaseEmpty())) {
    const safety = await createBackup({
      tag: 'pre-restore',
      key: options.key,
      encryption: options.encryption,
      folder: options.folder,
      now: options.now,
    })
    safetyName = safety.name
  }

  await replaceAllData(data)
  await updateSettings({
    onboardingComplete: true,
    goldBasis: data.preferences.goldBasis,
    themeMode: data.preferences.themeMode,
    showSurplusInNetWorthChange:
      data.preferences.showSurplusInNetWorthChange !== false,
    lastRestoreAt: (options.now ?? new Date()).toISOString(),
    ...(adoptedEncryption ? { encryption: adoptedEncryption } : {}),
  })

  return {
    counts: {
      assets: data.assets.length,
      liabilities: data.liabilities.length,
      activities: data.activities.length,
      snapshots: data.snapshots.length,
      quotes: data.quotes.length,
      tradeFills: data.tradeFills.length,
    },
    safetyName,
    encrypted: envelope.encrypted,
    adoptedEncryption: Boolean(adoptedEncryption),
  }
}

export interface BackupInspection {
  encrypted: boolean
  exportedAt: string
}

export function inspectBackup(text: string): BackupInspection {
  const envelope = parseEnvelope(text)
  return { encrypted: envelope.encrypted, exportedAt: envelope.exportedAt }
}
