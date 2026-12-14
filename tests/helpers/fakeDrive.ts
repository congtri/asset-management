import {
  DRIVE_FOLDER_MIME,
  type DriveApiClient,
  type DriveFile,
} from '../../src/services/google-drive/api/drive-api'
import { GoogleDriveError } from '../../src/services/google-drive/errors'
import type { GoogleDriveConfigRecord } from '../../src/domain/types'
import type { GoogleDriveConfigStore } from '../../src/services/google-drive/storage/drive-config-store'
import type {
  GoogleAccountProfile,
  GoogleAuthLike,
} from '../../src/services/google-drive/auth/google-auth'

const CREATED_AT = '2026-01-01T00:00:00.000Z'

export interface FakeDriveFile extends DriveFile {
  content?: string
}

/** In-memory Drive v3 stand-in with deterministic IDs and call recording. */
export class FakeDrive implements DriveApiClient {
  readonly files = new Map<string, FakeDriveFile>()
  readonly calls: Array<{ method: string; args: unknown[] }> = []
  readonly failures = new Map<string, GoogleDriveError>()
  private sequence = 0

  private record(method: string, args: unknown[]): void {
    this.calls.push({ method, args })
    const failure = this.failures.get(method)
    if (failure) {
      this.failures.delete(method)
      throw failure
    }
  }

  private nextId(prefix: string): string {
    this.sequence += 1
    return `${prefix}-${this.sequence}`
  }

  private require(id: string): FakeDriveFile {
    const file = this.files.get(id)
    if (!file) throw new GoogleDriveError('file-not-found', { status: 404 })
    return file
  }

  private copy(file: FakeDriveFile): DriveFile {
    const { content, ...metadata } = file
    void content
    return { ...metadata, parents: [...metadata.parents] }
  }

  seedFolder(name: string, parentId = 'root', id?: string): FakeDriveFile {
    const file: FakeDriveFile = {
      id: id ?? this.nextId('folder'),
      name,
      mimeType: DRIVE_FOLDER_MIME,
      size: null,
      createdTime: CREATED_AT,
      modifiedTime: CREATED_AT,
      parents: [parentId],
      trashed: false,
    }
    this.files.set(file.id, file)
    return file
  }

  seedFile(input: {
    id?: string
    name: string
    parentId: string
    content?: string
    modifiedTime?: string
    mimeType?: string
  }): FakeDriveFile {
    const file: FakeDriveFile = {
      id: input.id ?? this.nextId('file'),
      name: input.name,
      mimeType: input.mimeType ?? 'application/json',
      size: input.content ? input.content.length : 0,
      createdTime: CREATED_AT,
      modifiedTime: input.modifiedTime ?? CREATED_AT,
      parents: [input.parentId],
      trashed: false,
      content: input.content,
    }
    this.files.set(file.id, file)
    return file
  }

  countCalls(method: string): number {
    return this.calls.filter((call) => call.method === method).length
  }

  async createFolder(name: string, parentId = 'root'): Promise<DriveFile> {
    this.record('createFolder', [name, parentId])
    const file = this.seedFolder(name, parentId)
    return this.copy(file)
  }

  async findFolder(name: string, parentId: string): Promise<DriveFile | null> {
    this.record('findFolder', [name, parentId])
    const found = [...this.files.values()].find(
      (file) =>
        file.name === name &&
        file.mimeType === DRIVE_FOLDER_MIME &&
        file.parents.includes(parentId) &&
        !file.trashed,
    )
    return found ? this.copy(found) : null
  }

  async listFiles(folderId: string): Promise<DriveFile[]> {
    this.record('listFiles', [folderId])
    return [...this.files.values()]
      .filter((file) => file.parents.includes(folderId) && !file.trashed)
      .map((file) => this.copy(file))
  }

  async uploadFile(input: {
    folderId: string
    name: string
    content: string
    mimeType?: string
  }): Promise<DriveFile> {
    this.record('uploadFile', [input])
    const file = this.seedFile({
      name: input.name,
      parentId: input.folderId,
      content: input.content,
      mimeType: input.mimeType,
    })
    return this.copy(file)
  }

  async updateFile(fileId: string, input: { name?: string; content: string }): Promise<DriveFile> {
    this.record('updateFile', [fileId, input])
    const file = this.require(fileId)
    if (input.name) file.name = input.name
    file.content = input.content
    file.size = input.content.length
    return this.copy(file)
  }

  async downloadFile(fileId: string): Promise<string> {
    this.record('downloadFile', [fileId])
    const file = this.require(fileId)
    if (file.content === undefined) {
      throw new GoogleDriveError('invalid-response', { message: 'File has no media' })
    }
    return file.content
  }

  async deleteFile(fileId: string): Promise<void> {
    this.record('deleteFile', [fileId])
    this.require(fileId)
    this.files.delete(fileId)
  }

  async getFileMetadata(fileId: string): Promise<DriveFile> {
    this.record('getFileMetadata', [fileId])
    return this.copy(this.require(fileId))
  }
}

export class FakeDriveStore implements GoogleDriveConfigStore {
  config: GoogleDriveConfigRecord | null = null

  async load(): Promise<GoogleDriveConfigRecord | null> {
    return this.config
  }

  async save(config: GoogleDriveConfigRecord): Promise<GoogleDriveConfigRecord> {
    this.config = { ...config }
    return this.config
  }

  async clear(): Promise<void> {
    this.config = null
  }
}

export interface FakeAuthOptions {
  email?: string | null
  configured?: boolean
  connectError?: GoogleDriveError
  tokenError?: GoogleDriveError
}

export class FakeGoogleAuth implements GoogleAuthLike {
  configured: boolean
  email: string | null
  connectError?: GoogleDriveError
  tokenError?: GoogleDriveError
  connectCalls = 0
  tokenCalls: boolean[] = []
  invalidated = 0
  disconnected = false

  constructor(options: FakeAuthOptions = {}) {
    this.configured = options.configured ?? true
    this.email = options.email === undefined ? 'user@gmail.com' : options.email
    this.connectError = options.connectError
    this.tokenError = options.tokenError
  }

  isConfigured(): boolean {
    return this.configured
  }

  isConnected(): boolean {
    return !this.disconnected
  }

  getProfile(): GoogleAccountProfile | null {
    return { email: this.email, name: null }
  }

  async connect(): Promise<GoogleAccountProfile> {
    this.connectCalls += 1
    if (this.connectError) throw this.connectError
    return { email: this.email, name: null }
  }

  async getAccessToken(options: { interactive?: boolean } = {}): Promise<string> {
    this.tokenCalls.push(Boolean(options.interactive))
    if (this.tokenError) throw this.tokenError
    return 'access-token'
  }

  invalidate(): void {
    this.invalidated += 1
  }

  disconnect(): void {
    this.disconnected = true
  }
}
