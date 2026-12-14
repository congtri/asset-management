import {
  isBackupFileName,
  isEncryptedBackupName,
  isPinnedBackup,
  selectPrunable,
} from '../../../domain/backup'
import { DRIVE_JSON_MIME, type DriveApiClient, type DriveFile } from '../api/drive-api'
import { GoogleDriveError } from '../errors'

export interface RemoteBackupFile {
  id: string
  name: string
  size: number | null
  createdAt: string | null
  modifiedAt: string | null
  encrypted: boolean
  pinned: boolean
}

function toRemoteBackup(file: DriveFile): RemoteBackupFile {
  return {
    id: file.id,
    name: file.name,
    size: file.size,
    createdAt: file.createdTime,
    modifiedAt: file.modifiedTime,
    encrypted: isEncryptedBackupName(file.name),
    pinned: isPinnedBackup(file.name),
  }
}

/**
 * Backup operations scoped to one app-owned `backups` folder. Files outside
 * that folder are never listed, downloaded, or deleted.
 */
export class DriveBackupManager {
  constructor(
    private readonly api: DriveApiClient,
    private readonly folderId: string,
  ) {}

  async list(): Promise<RemoteBackupFile[]> {
    const files = await this.api.listFiles(this.folderId)
    return files
      .filter(
        (file) =>
          file.mimeType !== 'application/vnd.google-apps.folder' &&
          isBackupFileName(file.name),
      )
      .map(toRemoteBackup)
      .sort(
        (a, b) =>
          (b.modifiedAt ?? '').localeCompare(a.modifiedAt ?? '') ||
          b.name.localeCompare(a.name),
      )
  }

  async upload(name: string, text: string): Promise<RemoteBackupFile> {
    const file = await this.api.uploadFile({
      folderId: this.folderId,
      name,
      content: text,
      mimeType: DRIVE_JSON_MIME,
    })
    return toRemoteBackup(file)
  }

  async download(fileId: string): Promise<string> {
    await this.assertManagedFile(fileId)
    return this.api.downloadFile(fileId)
  }

  async remove(fileId: string): Promise<void> {
    await this.assertManagedFile(fileId)
    await this.api.deleteFile(fileId)
  }

  /**
   * Applies the retention limit with the same naming rules as local folder
   * backups: only regular backup names are pruned, pinned copies stay.
   */
  async prune(keep: number): Promise<string[]> {
    if (!Number.isInteger(keep) || keep < 0) {
      throw new GoogleDriveError('unknown', { message: 'Invalid retention limit' })
    }
    if (keep === 0) return []
    const files = await this.list()
    const prunable = new Set(selectPrunable(files.map((file) => file.name), keep))
    const deleted: string[] = []
    for (const file of files) {
      if (!prunable.has(file.name)) continue
      await this.api.deleteFile(file.id)
      deleted.push(file.name)
    }
    return deleted
  }

  /** Refuses file IDs that are not directly inside the app backup folder. */
  private async assertManagedFile(fileId: string): Promise<DriveFile> {
    if (typeof fileId !== 'string' || fileId.length === 0) {
      throw new GoogleDriveError('file-not-found')
    }
    const metadata = await this.api.getFileMetadata(fileId)
    if (metadata.trashed || !metadata.parents.includes(this.folderId)) {
      throw new GoogleDriveError('file-not-found', {
        message: 'File is not inside the app backup folder',
      })
    }
    if (!isBackupFileName(metadata.name)) {
      throw new GoogleDriveError('file-not-found', {
        message: 'File is not an app backup file',
      })
    }
    return metadata
  }
}
