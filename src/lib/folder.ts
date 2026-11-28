import {
  BackupError,
  isBackupFileName,
  isEncryptedBackupName,
  selectPrunable,
} from '../domain/backup'

export function supportsFolderBackup(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function'
}

export async function pickBackupFolder(): Promise<FileSystemDirectoryHandle> {
  if (typeof window.showDirectoryPicker !== 'function') {
    throw new BackupError('folder-permission')
  }
  return window.showDirectoryPicker({ id: 'asset-ledger-backups', mode: 'readwrite' })
}

export async function folderPermissionState(
  handle: FileSystemDirectoryHandle,
): Promise<PermissionState> {
  if (!handle.queryPermission) return 'granted'
  try {
    return await handle.queryPermission({ mode: 'readwrite' })
  } catch {
    return 'prompt'
  }
}

export async function ensureFolderPermission(
  handle: FileSystemDirectoryHandle,
): Promise<boolean> {
  const state = await folderPermissionState(handle)
  if (state === 'granted') return true
  if (!handle.requestPermission) return false
  try {
    return (await handle.requestPermission({ mode: 'readwrite' })) === 'granted'
  } catch {
    return false
  }
}

async function fileExists(handle: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  try {
    await handle.getFileHandle(name)
    return true
  } catch {
    return false
  }
}

function withCounter(name: string, counter: number): string {
  const suffix = name.endsWith('.enc.json') ? '.enc.json' : '.json'
  return `${name.slice(0, -suffix.length)}-${counter}${suffix}`
}

export async function writeBackupFile(
  handle: FileSystemDirectoryHandle,
  name: string,
  text: string,
): Promise<string> {
  if (!(await ensureFolderPermission(handle))) {
    throw new BackupError('folder-permission')
  }
  let finalName = name
  let counter = 2
  while (await fileExists(handle, finalName)) {
    finalName = withCounter(name, counter)
    counter += 1
  }
  const fileHandle = await handle.getFileHandle(finalName, { create: true })
  const writable = await fileHandle.createWritable()
  try {
    await writable.write(text)
  } finally {
    await writable.close()
  }
  return finalName
}

export async function listBackupNames(
  handle: FileSystemDirectoryHandle,
): Promise<string[]> {
  if (!(await ensureFolderPermission(handle))) {
    throw new BackupError('folder-permission')
  }
  const names: string[] = []
  for await (const name of handle.keys()) {
    if (isBackupFileName(name)) names.push(name)
  }
  return names.sort((a, b) => b.localeCompare(a))
}

export async function readBackupFile(
  handle: FileSystemDirectoryHandle,
  name: string,
): Promise<string> {
  if (!(await ensureFolderPermission(handle))) {
    throw new BackupError('folder-permission')
  }
  const fileHandle = await handle.getFileHandle(name)
  const file = await fileHandle.getFile()
  return file.text()
}

export async function deleteBackupFile(
  handle: FileSystemDirectoryHandle,
  name: string,
): Promise<void> {
  if (!(await ensureFolderPermission(handle))) {
    throw new BackupError('folder-permission')
  }
  await handle.removeEntry(name)
}

export interface PruneResult {
  deleted: string[]
  kept: number
}

export async function pruneBackupFolder(
  handle: FileSystemDirectoryHandle,
  keep = 30,
): Promise<PruneResult> {
  const names = await listBackupNames(handle)
  const prunable = selectPrunable(names, keep)
  for (const name of prunable) {
    await deleteBackupFile(handle, name)
  }
  return { deleted: prunable, kept: names.length - prunable.length }
}

export async function deleteUnencryptedBackups(
  handle: FileSystemDirectoryHandle,
): Promise<string[]> {
  const names = await listBackupNames(handle)
  const unencrypted = names.filter((name) => !isEncryptedBackupName(name))
  for (const name of unencrypted) {
    await deleteBackupFile(handle, name)
  }
  return unencrypted
}
