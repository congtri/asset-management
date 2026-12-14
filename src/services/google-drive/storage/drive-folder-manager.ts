import { DRIVE_FOLDER_MIME, type DriveApiClient } from '../api/drive-api'
import { BACKUP_FOLDER_NAME, EXPORT_FOLDER_NAME } from '../config'
import { GoogleDriveError } from '../errors'
import type { GoogleDriveConfig } from '../../../domain/types'

export interface DriveFolderIds {
  rootFolderId: string
  backupFolderId: string
  exportFolderId: string
}

export interface EnsuredDriveFolders extends DriveFolderIds {
  changed: boolean
  created: string[]
}

type FolderIdInput = Pick<
  GoogleDriveConfig,
  'rootFolderId' | 'backupFolderId' | 'exportFolderId'
>

/**
 * Creates or reuses the app-owned folder tree:
 * `<root>/backups` and `<root>/exports`.
 *
 * Only IDs stored by this app are trusted. Before creating anything the
 * manager checks the stored ID, then searches by name inside the expected
 * parent, so duplicate folders are not created on reconnect.
 */
export class DriveFolderManager {
  constructor(
    private readonly api: DriveApiClient,
    private readonly rootFolderName: string,
  ) {}

  async ensure(existing: Partial<FolderIdInput>): Promise<EnsuredDriveFolders> {
    const created: string[] = []
    let changed = false

    const root = await this.resolveFolder(
      existing.rootFolderId ?? null,
      this.rootFolderName,
      'root',
      created,
    )
    changed = changed || root.changed

    const backup = await this.resolveFolder(
      existing.backupFolderId ?? null,
      BACKUP_FOLDER_NAME,
      root.id,
      created,
    )
    changed = changed || backup.changed

    const exports = await this.resolveFolder(
      existing.exportFolderId ?? null,
      EXPORT_FOLDER_NAME,
      root.id,
      created,
    )
    changed = changed || exports.changed

    return {
      rootFolderId: root.id,
      backupFolderId: backup.id,
      exportFolderId: exports.id,
      changed,
      created,
    }
  }

  private async resolveFolder(
    existingId: string | null,
    name: string,
    parentId: string,
    created: string[],
  ): Promise<{ id: string; changed: boolean }> {
    if (existingId) {
      const metadata = await this.readExisting(existingId, parentId)
      if (metadata) return { id: metadata.id, changed: false }
    }

    const found = await this.api.findFolder(name, parentId)
    if (found) {
      if (found.mimeType !== DRIVE_FOLDER_MIME || found.trashed) {
        throw new GoogleDriveError('invalid-response', {
          message: `Drive returned a non-folder for ${name}`,
        })
      }
      return { id: found.id, changed: found.id !== existingId }
    }

    const folder = await this.api.createFolder(name, parentId)
    created.push(name)
    return { id: folder.id, changed: true }
  }

  private async readExisting(existingId: string, parentId: string) {
    try {
      const metadata = await this.api.getFileMetadata(existingId)
      if (metadata.mimeType !== DRIVE_FOLDER_MIME || metadata.trashed) return null
      // A folder moved elsewhere is not reused for this app tree.
      if (metadata.parents.length > 0 && !metadata.parents.includes(parentId)) return null
      return metadata
    } catch (error) {
      if (
        error instanceof GoogleDriveError &&
        (error.code === 'file-not-found' || error.code === 'permission-denied')
      ) {
        return null
      }
      throw error
    }
  }
}
