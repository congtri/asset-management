import { describe, expect, it } from 'vitest'
import { DriveFolderManager } from '../src/services/google-drive/storage/drive-folder-manager'
import { FakeDrive } from './helpers/fakeDrive'
import { DRIVE_FOLDER_MIME } from '../src/services/google-drive/api/drive-api'

function setup() {
  const drive = new FakeDrive()
  const manager = new DriveFolderManager(drive, 'Asset Ledger')
  return { drive, manager }
}

function folderIds(drive: FakeDrive, prefix: 'backups' | 'exports' | 'Asset Ledger') {
  return [...drive.files.values()]
    .filter((file) => file.name === prefix && file.mimeType === DRIVE_FOLDER_MIME)
    .map((file) => file.id)
}

describe('DriveFolderManager', () => {
  it('creates the root, backups and exports folders', async () => {
    const { drive, manager } = setup()
    const result = await manager.ensure({})

    const root = drive.files.get(result.rootFolderId)
    const backups = drive.files.get(result.backupFolderId)
    const exports = drive.files.get(result.exportFolderId)

    expect(root).toMatchObject({ name: 'Asset Ledger', parents: ['root'] })
    expect(backups).toMatchObject({ name: 'backups', parents: [result.rootFolderId] })
    expect(exports).toMatchObject({ name: 'exports', parents: [result.rootFolderId] })
    expect(result.changed).toBe(true)
    expect(result.created).toEqual(['Asset Ledger', 'backups', 'exports'])
  })

  it('reuses stored folder IDs without searching or creating', async () => {
    const { drive, manager } = setup()
    const first = await manager.ensure({})
    const callsBefore = drive.calls.length

    const second = await manager.ensure(first)
    expect(second).toMatchObject({
      rootFolderId: first.rootFolderId,
      backupFolderId: first.backupFolderId,
      exportFolderId: first.exportFolderId,
      changed: false,
      created: [],
    })
    expect(drive.calls.length).toBe(callsBefore + 3)
    expect(drive.countCalls('findFolder')).toBe(3)
    expect(drive.countCalls('createFolder')).toBe(3)
  })

  it('reuses an existing app folder found by name when the stored ID is invalid', async () => {
    const { drive, manager } = setup()
    const root = drive.seedFolder('Asset Ledger', 'root')
    const backups = drive.seedFolder('backups', root.id)
    const exports = drive.seedFolder('exports', root.id)

    const result = await manager.ensure({
      rootFolderId: 'deleted-root',
      backupFolderId: 'deleted-backups',
      exportFolderId: 'deleted-exports',
    })

    expect(result).toMatchObject({
      rootFolderId: root.id,
      backupFolderId: backups.id,
      exportFolderId: exports.id,
      created: [],
    })
    expect(drive.countCalls('createFolder')).toBe(0)
  })

  it('does not create duplicate folders across repeated initialisations', async () => {
    const { drive, manager } = setup()
    const first = await manager.ensure({})
    await manager.ensure(first)
    await manager.ensure(first)

    expect(folderIds(drive, 'Asset Ledger')).toHaveLength(1)
    expect(folderIds(drive, 'backups')).toHaveLength(1)
    expect(folderIds(drive, 'exports')).toHaveLength(1)
    expect(drive.countCalls('createFolder')).toBe(3)
  })

  it('creates a fresh subfolder when a stored folder was moved away', async () => {
    const { drive, manager } = setup()
    const root = drive.seedFolder('Asset Ledger', 'root')
    const moved = drive.seedFolder('backups', 'elsewhere')
    const exports = drive.seedFolder('exports', root.id)

    const result = await manager.ensure({
      rootFolderId: root.id,
      backupFolderId: moved.id,
      exportFolderId: exports.id,
    })

    expect(result.backupFolderId).not.toBe(moved.id)
    expect(drive.files.get(result.backupFolderId)?.parents).toEqual([root.id])
    expect(result.changed).toBe(true)
  })

  it('ignores a stored ID that points to a file, not a folder', async () => {
    const { drive, manager } = setup()
    const root = drive.seedFolder('Asset Ledger', 'root')
    const wrong = drive.seedFile({ name: 'not-a-folder', parentId: root.id })
    const exports = drive.seedFolder('exports', root.id)

    const result = await manager.ensure({
      rootFolderId: root.id,
      backupFolderId: wrong.id,
      exportFolderId: exports.id,
    })

    expect(result.backupFolderId).not.toBe(wrong.id)
    expect(drive.files.get(result.backupFolderId)?.mimeType).toBe(DRIVE_FOLDER_MIME)
  })
})
