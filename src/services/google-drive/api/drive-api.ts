import { GoogleDriveError } from '../errors'

export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder'
export const DRIVE_JSON_MIME = 'application/json'

const DEFAULT_BASE_URL = 'https://www.googleapis.com/drive/v3'
const FILE_FIELDS =
  'id,name,mimeType,size,createdTime,modifiedTime,parents,trashed'
const LIST_PAGE_SIZE = 100
const MAX_LIST_PAGES = 20
const MAX_RETRIES = 2

export interface DriveFile {
  id: string
  name: string
  mimeType: string
  size: number | null
  createdTime: string | null
  modifiedTime: string | null
  parents: string[]
  trashed: boolean
}

export interface DriveApiClient {
  createFolder: (name: string, parentId?: string) => Promise<DriveFile>
  findFolder: (name: string, parentId: string) => Promise<DriveFile | null>
  listFiles: (folderId: string) => Promise<DriveFile[]>
  uploadFile: (input: {
    folderId: string
    name: string
    content: string
    mimeType?: string
  }) => Promise<DriveFile>
  updateFile: (fileId: string, input: { name?: string; content: string }) => Promise<DriveFile>
  downloadFile: (fileId: string) => Promise<string>
  deleteFile: (fileId: string) => Promise<void>
  getFileMetadata: (fileId: string) => Promise<DriveFile>
}

export interface DriveApiOptions {
  getAccessToken: () => Promise<string>
  /** Drops a rejected token so the next request obtains a fresh one. */
  invalidateToken?: () => void
  fetchImpl?: typeof fetch
  baseUrl?: string
  sleep?: (ms: number) => Promise<void>
  maxRetries?: number
}

function escapeQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
}

function parseSize(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function parseParents(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string')
}

function toDriveFile(raw: unknown): DriveFile {
  if (typeof raw !== 'object' || raw === null) {
    throw new GoogleDriveError('invalid-response', { message: 'Drive file payload is missing' })
  }
  const record = raw as Record<string, unknown>
  if (typeof record.id !== 'string' || typeof record.name !== 'string') {
    throw new GoogleDriveError('invalid-response', { message: 'Drive file id or name is missing' })
  }
  return {
    id: record.id,
    name: record.name,
    mimeType: typeof record.mimeType === 'string' ? record.mimeType : '',
    size: parseSize(record.size),
    createdTime: typeof record.createdTime === 'string' ? record.createdTime : null,
    modifiedTime: typeof record.modifiedTime === 'string' ? record.modifiedTime : null,
    parents: parseParents(record.parents),
    trashed: record.trashed === true,
  }
}

function retryAfterMs(response: Response): number | undefined {
  const header = response.headers.get('retry-after')
  if (!header) return undefined
  const seconds = Number(header)
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined
  return Math.min(seconds * 1000, 10_000)
}

async function errorFromResponse(response: Response): Promise<GoogleDriveError> {
  let reason: string | undefined
  let message: string | undefined
  try {
    const payload = (await response.json()) as unknown
    if (typeof payload === 'object' && payload !== null) {
      const error = (payload as Record<string, unknown>).error
      if (typeof error === 'object' && error !== null) {
        const record = error as Record<string, unknown>
        if (typeof record.message === 'string') message = record.message
        const errors = record.errors
        if (Array.isArray(errors) && errors.length > 0) {
          const first = errors[0] as Record<string, unknown>
          if (typeof first.reason === 'string') reason = first.reason
        }
        if (!reason && typeof record.status === 'string') reason = record.status
      }
    }
  } catch {
    // Some failures return HTML or an empty body.
  }

  const status = response.status
  const base = { status, reason, message }
  if (status === 401) return new GoogleDriveError('auth-required', base)
  if (status === 404) return new GoogleDriveError('file-not-found', base)
  if (status === 429) {
    return new GoogleDriveError('rate-limited', { ...base, retryAfterMs: retryAfterMs(response) })
  }
  if (status === 403) {
    if (
      reason === 'rateLimitExceeded' ||
      reason === 'userRateLimitExceeded' ||
      reason === 'quotaExceeded' ||
      reason === 'dailyLimitExceeded'
    ) {
      return new GoogleDriveError('rate-limited', {
        ...base,
        retryAfterMs: retryAfterMs(response),
      })
    }
    if (reason === 'insufficientFilePermissions' || reason === 'appNotAuthorizedToFile') {
      return new GoogleDriveError('permission-denied', base)
    }
    return new GoogleDriveError('permission-denied', base)
  }
  if (status >= 500) {
    return new GoogleDriveError('api-unavailable', {
      ...base,
      retryAfterMs: retryAfterMs(response),
    })
  }
  return new GoogleDriveError('unknown', base)
}

/**
 * Minimal Google Drive v3 client. It only exposes the operations the app
 * needs, keeps Google-specific details out of the UI, and retries safe
 * read/write calls after rate limits or transient failures.
 */
export class DriveApi implements DriveApiClient {
  private readonly getAccessToken: () => Promise<string>
  private readonly invalidateToken?: () => void
  private readonly fetchImpl: typeof fetch
  private readonly baseUrl: string
  private readonly sleep: (ms: number) => Promise<void>
  private readonly maxRetries: number

  constructor(options: DriveApiOptions) {
    if (typeof fetch !== 'function' && !options.fetchImpl) {
      throw new GoogleDriveError('network', { message: 'fetch is not available' })
    }
    this.getAccessToken = options.getAccessToken
    this.invalidateToken = options.invalidateToken
    this.fetchImpl = options.fetchImpl ?? fetch.bind(globalThis)
    this.baseUrl = options.baseUrl ?? DEFAULT_BASE_URL
    this.sleep =
      options.sleep ?? ((ms) => new Promise((resolve) => globalThis.setTimeout(resolve, ms)))
    this.maxRetries = options.maxRetries ?? MAX_RETRIES
  }

  async createFolder(name: string, parentId = 'root'): Promise<DriveFile> {
    const response = await this.request(
      `/files?fields=${encodeURIComponent(FILE_FIELDS)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          mimeType: DRIVE_FOLDER_MIME,
          parents: [parentId],
        }),
      },
    )
    return toDriveFile(await this.readJson(response))
  }

  async findFolder(name: string, parentId: string): Promise<DriveFile | null> {
    const query = [
      `name = '${escapeQueryValue(name)}'`,
      `mimeType = '${DRIVE_FOLDER_MIME}'`,
      `'${escapeQueryValue(parentId)}' in parents`,
      'trashed = false',
    ].join(' and ')
    const files = await this.listByQuery(query, 'createdTime')
    return files[0] ?? null
  }

  async listFiles(folderId: string): Promise<DriveFile[]> {
    const query = `'${escapeQueryValue(folderId)}' in parents and trashed = false`
    return this.listByQuery(query, 'modifiedTime desc')
  }

  async uploadFile(input: {
    folderId: string
    name: string
    content: string
    mimeType?: string
  }): Promise<DriveFile> {
    const mimeType = input.mimeType ?? DRIVE_JSON_MIME
    const body = new FormData()
    body.append(
      'metadata',
      new Blob(
        [
          JSON.stringify({
            name: input.name,
            mimeType,
            parents: [input.folderId],
          }),
        ],
        { type: DRIVE_JSON_MIME },
      ),
    )
    body.append('file', new Blob([input.content], { type: mimeType }))
    const response = await this.request(
      `/files?uploadType=multipart&fields=${encodeURIComponent(FILE_FIELDS)}`,
      { method: 'POST', body },
    )
    return toDriveFile(await this.readJson(response))
  }

  async updateFile(
    fileId: string,
    input: { name?: string; content: string },
  ): Promise<DriveFile> {
    const mimeType = DRIVE_JSON_MIME
    const body = new FormData()
    body.append(
      'metadata',
      new Blob([JSON.stringify(input.name ? { name: input.name } : {})], {
        type: DRIVE_JSON_MIME,
      }),
    )
    body.append('file', new Blob([input.content], { type: mimeType }))
    const response = await this.request(
      `/files/${encodeURIComponent(fileId)}?uploadType=multipart&fields=${encodeURIComponent(
        FILE_FIELDS,
      )}`,
      { method: 'PATCH', body },
    )
    return toDriveFile(await this.readJson(response))
  }

  async downloadFile(fileId: string): Promise<string> {
    const response = await this.request(`/files/${encodeURIComponent(fileId)}?alt=media`)
    return response.text()
  }

  async deleteFile(fileId: string): Promise<void> {
    await this.request(`/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' })
  }

  async getFileMetadata(fileId: string): Promise<DriveFile> {
    const response = await this.request(
      `/files/${encodeURIComponent(fileId)}?fields=${encodeURIComponent(FILE_FIELDS)}`,
    )
    return toDriveFile(await this.readJson(response))
  }

  private async listByQuery(query: string, orderBy: string): Promise<DriveFile[]> {
    const files: DriveFile[] = []
    let pageToken: string | null = null
    for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
      const params = new URLSearchParams({
        q: query,
        orderBy,
        pageSize: String(LIST_PAGE_SIZE),
        spaces: 'drive',
        fields: 'nextPageToken,files(id,name,mimeType,size,createdTime,modifiedTime,parents,trashed)',
      })
      if (pageToken) params.set('pageToken', pageToken)
      const response = await this.request(`/files?${params.toString()}`)
      const payload = await this.readJson(response)
      if (typeof payload !== 'object' || payload === null) {
        throw new GoogleDriveError('invalid-response', { message: 'Drive list payload is invalid' })
      }
      const record = payload as Record<string, unknown>
      const items = record.files
      if (items !== undefined) {
        if (!Array.isArray(items)) {
          throw new GoogleDriveError('invalid-response', { message: 'Drive files is not an array' })
        }
        for (const item of items) files.push(toDriveFile(item))
      }
      const next = record.nextPageToken
      pageToken = typeof next === 'string' && next.length > 0 ? next : null
      if (!pageToken) break
    }
    return files
  }

  private async readJson(response: Response): Promise<unknown> {
    try {
      return await response.json()
    } catch (error) {
      throw new GoogleDriveError('invalid-response', { cause: error })
    }
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    const url = path.startsWith('http') ? path : `${this.baseUrl}${path}`
    const method = (init.method ?? 'GET').toUpperCase()
    // A 5xx on a create/upload may have been processed; do not repeat it and
    // risk duplicate folders or backup files. Rate limits are safe to retry.
    const canRetryServerError = method !== 'POST'
    let refreshed = false
    let attempt = 0

    for (;;) {
      const token = await this.getAccessToken()
      const headers = new Headers(init.headers)
      headers.set('Authorization', `Bearer ${token}`)

      let response: Response
      try {
        response = await this.fetchImpl(url, { ...init, headers })
      } catch (error) {
        throw new GoogleDriveError('network', { cause: error })
      }

      if (response.ok) return response

      const error = await errorFromResponse(response)
      if (error.code === 'auth-required' && !refreshed && this.invalidateToken) {
        refreshed = true
        this.invalidateToken()
        continue
      }
      if (
        attempt < this.maxRetries &&
        (error.code === 'rate-limited' ||
          (error.code === 'api-unavailable' && canRetryServerError))
      ) {
        attempt += 1
        await this.sleep(error.retryAfterMs ?? 500 * 2 ** (attempt - 1))
        continue
      }
      throw error
    }
  }
}
