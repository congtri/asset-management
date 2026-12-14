import { describe, expect, it, vi } from 'vitest'
import { DriveApi, DRIVE_FOLDER_MIME } from '../src/services/google-drive/api/drive-api'

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

function driveFile(id: string, name: string, mimeType = 'application/json') {
  return {
    id,
    name,
    mimeType,
    size: '42',
    createdTime: '2026-03-31T08:09:10.000Z',
    modifiedTime: '2026-03-31T08:09:10.000Z',
    parents: ['backups'],
    trashed: false,
  }
}

function setup(
  handler: (url: string, init: RequestInit) => Promise<Response> | Response,
  options: { maxRetries?: number } = {},
) {
  let tokens = 0
  const getAccessToken = vi.fn(async () => {
    tokens += 1
    return `token-${tokens}`
  })
  const invalidateToken = vi.fn()
  const sleep = vi.fn(async () => undefined)
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init ?? {}),
  )
  const api = new DriveApi({
    getAccessToken,
    invalidateToken,
    sleep,
    fetchImpl: fetchImpl as unknown as typeof fetch,
    maxRetries: options.maxRetries ?? 2,
  })
  return { api, fetchImpl, getAccessToken, invalidateToken, sleep }
}

describe('DriveApi', () => {
  it('creates a folder with the app-owned metadata', async () => {
    const { api, fetchImpl } = setup(() =>
      jsonResponse(driveFile('folder-1', 'Asset Ledger', DRIVE_FOLDER_MIME)),
    )

    const folder = await api.createFolder('Asset Ledger', 'root')
    expect(folder.id).toBe('folder-1')

    const [url, init] = fetchImpl.mock.calls[0] ?? []
    expect(String(url)).toContain('/files?fields=')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({
      name: 'Asset Ledger',
      mimeType: DRIVE_FOLDER_MIME,
      parents: ['root'],
    })
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer token-1')
  })

  it('paginates file listings until there is no next page', async () => {
    const calls: string[] = []
    const { api } = setup((url) => {
      calls.push(url)
      if (calls.length === 1) {
        return jsonResponse({
          files: [driveFile('a', 'asset-backup-2026-03-31T080910.json')],
          nextPageToken: 'page-2',
        })
      }
      return jsonResponse({
        files: [driveFile('b', 'asset-backup-2026-03-30T080910.json')],
      })
    })

    const files = await api.listFiles('folder-1')
    expect(files.map((file) => file.id)).toEqual(['a', 'b'])
    expect(calls).toHaveLength(2)
    const query = new URL(calls[0] ?? '').searchParams.get('q')
    expect(query).toContain("'folder-1' in parents")
    expect(calls[1]).toContain('pageToken=page-2')
  })

  it('escapes folder names and parent IDs in search queries', async () => {
    const { api, fetchImpl } = setup(() => jsonResponse({ files: [] }))
    await api.findFolder("O'Brien \\ folder", "parent'id")

    const url = new URL(String(fetchImpl.mock.calls[0]?.[0]))
    const query = url.searchParams.get('q') ?? ''
    expect(query).toContain("name = 'O\\'Brien \\\\ folder'")
    expect(query).toContain("'parent\\'id' in parents")
  })

  it('uploads a JSON file as multipart content', async () => {
    const content = '{"format":"asset-ledger"}'
    const { api, fetchImpl } = setup(() =>
      jsonResponse(driveFile('file-1', 'asset-backup-2026-03-31T080910.json')),
    )

    const file = await api.uploadFile({
      folderId: 'backups',
      name: 'asset-backup-2026-03-31T080910.json',
      content,
    })
    expect(file.id).toBe('file-1')

    const [url, init] = fetchImpl.mock.calls[0] ?? []
    expect(String(url)).toContain('uploadType=multipart')
    expect(init?.method).toBe('POST')
    const form = init?.body as FormData
    const metadata = form.get('metadata') as Blob
    expect(JSON.parse(await metadata.text())).toEqual({
      name: 'asset-backup-2026-03-31T080910.json',
      mimeType: 'application/json',
      parents: ['backups'],
    })
    const media = form.get('file') as Blob
    expect(await media.text()).toBe(content)
  })

  it('updates an existing file with PATCH', async () => {
    const { api, fetchImpl } = setup(() =>
      jsonResponse(driveFile('file-1', 'renamed.json')),
    )
    await api.updateFile('file-1', { name: 'renamed.json', content: '{"a":1}' })

    const [url, init] = fetchImpl.mock.calls[0] ?? []
    expect(String(url)).toContain('/files/file-1?uploadType=multipart')
    expect(init?.method).toBe('PATCH')
    const form = init?.body as FormData
    expect(await (form.get('metadata') as Blob).text()).toBe('{"name":"renamed.json"}')
  })

  it('downloads media content', async () => {
    const { api, fetchImpl } = setup(() => new Response('{"ok":true}', { status: 200 }))
    await expect(api.downloadFile('file-1')).resolves.toBe('{"ok":true}')
    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain('/files/file-1?alt=media')
  })

  it('deletes a file', async () => {
    const { api, fetchImpl } = setup(() => new Response(null, { status: 204 }))
    await expect(api.deleteFile('file-1')).resolves.toBeUndefined()
    expect(fetchImpl.mock.calls[0]?.[1]?.method).toBe('DELETE')
  })

  it('reads file metadata', async () => {
    const { api } = setup(() => jsonResponse(driveFile('file-1', 'backup.json')))
    const metadata = await api.getFileMetadata('file-1')
    expect(metadata).toMatchObject({
      id: 'file-1',
      name: 'backup.json',
      size: 42,
      parents: ['backups'],
      trashed: false,
    })
  })

  it('maps missing files and permission failures', async () => {
    const missing = setup(() =>
      jsonResponse({ error: { message: 'Not found', errors: [{ reason: 'notFound' }] } }, 404),
    )
    await expect(missing.api.getFileMetadata('missing')).rejects.toMatchObject({
      code: 'file-not-found',
      status: 404,
    })

    const denied = setup(() =>
      jsonResponse(
        {
          error: {
            message: 'Forbidden',
            errors: [{ reason: 'insufficientFilePermissions' }],
          },
        },
        403,
      ),
    )
    await expect(denied.api.getFileMetadata('file')).rejects.toMatchObject({
      code: 'permission-denied',
    })
  })

  it('refreshes the token once after a 401', async () => {
    const { api, fetchImpl, invalidateToken, getAccessToken } = setup((_url, init) => {
      const auth = new Headers(init.headers).get('authorization')
      if (auth === 'Bearer token-1') {
        return jsonResponse({ error: { message: 'Invalid credentials' } }, 401)
      }
      return jsonResponse(driveFile('file-1', 'backup.json'))
    })

    const metadata = await api.getFileMetadata('file-1')
    expect(metadata.id).toBe('file-1')
    expect(invalidateToken).toHaveBeenCalledTimes(1)
    expect(getAccessToken).toHaveBeenCalledTimes(2)
    const secondAuth = new Headers(fetchImpl.mock.calls[1]?.[1]?.headers).get('authorization')
    expect(secondAuth).toBe('Bearer token-2')
  })

  it('retries rate limits using Retry-After and then succeeds', async () => {
    let calls = 0
    const { api, sleep } = setup(() => {
      calls += 1
      if (calls === 1) {
        return jsonResponse(
          { error: { message: 'Rate', errors: [{ reason: 'rateLimitExceeded' }] } },
          429,
          { 'Retry-After': '1' },
        )
      }
      return jsonResponse(driveFile('file-1', 'backup.json'))
    })

    await expect(api.getFileMetadata('file-1')).resolves.toMatchObject({ id: 'file-1' })
    expect(sleep).toHaveBeenCalledWith(1000)
    expect(calls).toBe(2)
  })

  it('gives up after retrying transient failures', async () => {
    const { api, fetchImpl } = setup(
      () => jsonResponse({ error: { message: 'Down' } }, 503),
      { maxRetries: 2 },
    )

    await expect(api.listFiles('folder-1')).rejects.toMatchObject({
      code: 'api-unavailable',
    })
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })

  it('does not retry an ambiguous create failure', async () => {
    const { api, fetchImpl } = setup(
      () => jsonResponse({ error: { message: 'Down' } }, 503),
      { maxRetries: 2 },
    )

    await expect(api.createFolder('Asset Ledger')).rejects.toMatchObject({
      code: 'api-unavailable',
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('maps fetch rejections to network errors', async () => {
    const { api } = setup(() => {
      throw new TypeError('Failed to fetch')
    })
    await expect(api.listFiles('folder-1')).rejects.toMatchObject({ code: 'network' })
  })

  it('maps malformed JSON to an invalid response', async () => {
    const { api } = setup(() => new Response('not json', { status: 200 }))
    await expect(api.getFileMetadata('file-1')).rejects.toMatchObject({
      code: 'invalid-response',
    })
  })
})
