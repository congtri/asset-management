import { describe, expect, it } from 'vitest'
import { BackupError } from '../src/domain/backup'
import {
  deleteBackupFile,
  deleteUnencryptedBackups,
  ensureFolderPermission,
  folderPermissionState,
  listBackupNames,
  pruneBackupFolder,
  readBackupFile,
  supportsFolderBackup,
  writeBackupFile,
} from '../src/lib/folder'
import { MockDirectory } from './helpers/mockFolder'

const errorCode = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise
  } catch (error) {
    if (error instanceof BackupError) return error.code
    throw error
  }
  throw new Error('expected a BackupError')
}

const name = (stamp: string, suffix = '') => `asset-backup-${stamp}${suffix}.json`

describe('folder support', () => {
  it('reports no support outside a Chromium browser', () => {
    expect(supportsFolderBackup()).toBe(false)
  })
})

describe('permissions', () => {
  it('reads the permission state', async () => {
    const folder = new MockDirectory()
    expect(await folderPermissionState(folder.asHandle())).toBe('granted')
  })

  it('requests permission when it is only prompted', async () => {
    const folder = new MockDirectory()
    folder.permission = 'prompt'
    expect(await ensureFolderPermission(folder.asHandle())).toBe(true)
  })

  it('fails when permission is denied', async () => {
    const folder = new MockDirectory()
    folder.permission = 'denied'
    expect(await ensureFolderPermission(folder.asHandle())).toBe(false)
  })

  it('refuses to write without permission', async () => {
    const folder = new MockDirectory()
    folder.permission = 'denied'
    expect(await errorCode(writeBackupFile(folder.asHandle(), name('2026-01-01T000000'), 'x'))).toBe(
      'folder-permission',
    )
  })
})

describe('writeBackupFile', () => {
  it('writes a backup file', async () => {
    const folder = new MockDirectory()
    const fileName = name('2026-01-01T000000')
    expect(await writeBackupFile(folder.asHandle(), fileName, '{"a":1}')).toBe(fileName)
    expect(folder.files.get(fileName)).toBe('{"a":1}')
  })

  it('adds a counter instead of overwriting', async () => {
    const folder = new MockDirectory()
    const fileName = name('2026-01-01T000000')
    await writeBackupFile(folder.asHandle(), fileName, 'first')
    expect(await writeBackupFile(folder.asHandle(), fileName, 'second')).toBe(
      name('2026-01-01T000000', '-2'),
    )
    expect(folder.files.get(fileName)).toBe('first')
  })

  it('keeps the .enc.json suffix when adding a counter', async () => {
    const folder = new MockDirectory()
    const fileName = name('2026-01-01T000000', '.enc')
    await writeBackupFile(folder.asHandle(), fileName, 'first')
    expect(await writeBackupFile(folder.asHandle(), fileName, 'second')).toBe(
      name('2026-01-01T000000', '-2.enc'),
    )
  })
})

describe('listBackupNames', () => {
  it('lists only backup files, newest first', async () => {
    const folder = new MockDirectory()
    folder.files.set(name('2026-01-01T000000'), '')
    folder.files.set(name('2026-03-01T000000'), '')
    folder.files.set(name('2026-02-01T000000', '-snapshot-manual'), '')
    folder.files.set('notes.txt', '')
    expect(await listBackupNames(folder.asHandle())).toEqual([
      name('2026-03-01T000000'),
      name('2026-02-01T000000', '-snapshot-manual'),
      name('2026-01-01T000000'),
    ])
  })
})

describe('reading and deleting', () => {
  it('reads a backup file', async () => {
    const folder = new MockDirectory()
    folder.files.set(name('2026-01-01T000000'), '{"hello":"world"}')
    expect(await readBackupFile(folder.asHandle(), name('2026-01-01T000000'))).toBe(
      '{"hello":"world"}',
    )
  })

  it('deletes a backup file', async () => {
    const folder = new MockDirectory()
    const fileName = name('2026-01-01T000000')
    folder.files.set(fileName, '')
    await deleteBackupFile(folder.asHandle(), fileName)
    expect(folder.files.has(fileName)).toBe(false)
  })
})

describe('pruneBackupFolder', () => {
  it('keeps the newest regular backups and pinned copies', async () => {
    const folder = new MockDirectory()
    for (let index = 0; index < 5; index++) {
      folder.files.set(name(`2026-01-0${index + 1}T000000`), '')
    }
    folder.files.set(name('2025-01-01T000000', '-snapshot-old'), '')

    const result = await pruneBackupFolder(folder.asHandle(), 2)
    expect(result.deleted).toHaveLength(3)
    expect(result.kept).toBe(3)
    expect(folder.files.has(name('2026-01-05T000000'))).toBe(true)
    expect(folder.files.has(name('2026-01-04T000000'))).toBe(true)
    expect(folder.files.has(name('2025-01-01T000000', '-snapshot-old'))).toBe(true)
  })
})

describe('deleteUnencryptedBackups', () => {
  it('removes unencrypted files and keeps encrypted ones', async () => {
    const folder = new MockDirectory()
    folder.files.set(name('2026-01-01T000000'), '')
    folder.files.set(name('2026-01-02T000000', '.enc'), '')
    folder.files.set(name('2026-01-03T000000', '-snapshot-manual'), '')

    const deleted = await deleteUnencryptedBackups(folder.asHandle())
    expect(deleted).toHaveLength(2)
    expect(folder.files.has(name('2026-01-01T000000'))).toBe(false)
    expect(folder.files.has(name('2026-01-03T000000', '-snapshot-manual'))).toBe(false)
    expect(folder.files.has(name('2026-01-02T000000', '.enc'))).toBe(true)
  })
})
