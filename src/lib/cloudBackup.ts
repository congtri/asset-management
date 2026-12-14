import { updateSettings } from '../db/db'
import type { GoogleDriveConfigRecord } from '../domain/types'
import type { RemoteBackupFile, GoogleDriveService } from '../services/google-drive'
import { prepareBackup, type BackupContentOptions } from './backupService'

export interface CloudBackupResult {
  name: string
  encrypted: boolean
  at: string
  file: RemoteBackupFile
  pruned: string[]
  config: GoogleDriveConfigRecord
}

/**
 * Reuses the local backup serializer, then uploads the same payload to Google
 * Drive. A failed upload throws before the local backup timestamp is updated.
 */
export async function backupToGoogleDrive(
  drive: GoogleDriveService,
  options: BackupContentOptions,
): Promise<CloudBackupResult> {
  const prepared = await prepareBackup(options)
  const result = await drive.uploadBackup({
    name: prepared.name,
    text: prepared.text,
    at: prepared.at,
  })
  await updateSettings({ lastBackupAt: prepared.at.toISOString() })
  return {
    name: prepared.name,
    encrypted: prepared.encrypted,
    at: prepared.at.toISOString(),
    file: result.file,
    pruned: result.pruned,
    config: result.config,
  }
}
