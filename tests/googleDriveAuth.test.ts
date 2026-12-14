import { describe, expect, it, vi } from 'vitest'
import {
  GoogleAuth,
  type GoogleTokenClientLike,
} from '../src/services/google-drive/auth/google-auth'
import type {
  GoogleTokenClientConfig,
  GoogleTokenError,
  GoogleTokenResponse,
} from '../src/services/google-drive/auth/google-gis'
import { GoogleDriveError } from '../src/services/google-drive/errors'

interface TokenStep {
  response?: GoogleTokenResponse
  error?: GoogleTokenError
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function setup(options: {
  steps: TokenStep[]
  now?: () => number
  fetchImpl?: typeof fetch
  clientId?: string
}) {
  const prompts: string[] = []
  let index = 0
  const auth = new GoogleAuth({
    clientId: options.clientId ?? 'client-id.apps.googleusercontent.com',
    loadScript: async () => undefined,
    fetchImpl:
      options.fetchImpl ??
      vi.fn(async () => jsonResponse({ email: 'user@gmail.com', name: 'User' })),
    now: options.now ?? (() => 1_000_000),
    createTokenClient: (config: GoogleTokenClientConfig): GoogleTokenClientLike => ({
      requestAccessToken(overrides) {
        prompts.push(overrides?.prompt ?? '')
        const step = options.steps[index] ?? options.steps[options.steps.length - 1]
        index += 1
        if (step?.error) config.error_callback?.(step.error)
        else if (step?.response) config.callback(step.response)
      },
    }),
  })
  return { auth, prompts }
}

const token = (expiresIn = 3600): TokenStep => ({
  response: {
    access_token: `token-${expiresIn}`,
    expires_in: expiresIn,
    scope: 'openid email https://www.googleapis.com/auth/drive.file',
    token_type: 'Bearer',
  },
})

describe('GoogleAuth', () => {
  it('connects interactively and loads the account email', async () => {
    const { auth, prompts } = setup({ steps: [token()] })
    const profile = await auth.connect()

    expect(profile.email).toBe('user@gmail.com')
    expect(prompts).toEqual(['select_account'])
    expect(auth.isConnected()).toBe(true)
    expect(await auth.getAccessToken()).toBe('token-3600')
    expect(prompts).toHaveLength(1)
  })

  it('renews an expired token silently before the expiry boundary', async () => {
    let now = 1_000_000
    const { auth, prompts } = setup({
      steps: [token(3600), token(120)],
      now: () => now,
    })
    await auth.connect()

    now += 3_600_000 - 30_000
    expect(await auth.getAccessToken()).toBe('token-120')
    expect(prompts).toEqual(['select_account', ''])
  })

  it('requires interaction when a silent renewal fails', async () => {
    let now = 1_000_000
    const { auth, prompts } = setup({
      steps: [
        token(60),
        { response: { error: 'interaction_required' } },
        { response: { error: 'interaction_required' } },
        token(300),
      ],
      now: () => now,
    })
    await auth.connect()
    now += 120_000

    await expect(auth.getAccessToken()).rejects.toMatchObject({ code: 'auth-required' })

    expect(await auth.getAccessToken({ interactive: true })).toBe('token-300')
    expect(prompts).toEqual(['select_account', '', '', 'select_account'])
  })

  it('maps a cancelled consent screen to auth-cancelled', async () => {
    const { auth } = setup({ steps: [{ response: { error: 'access_denied' } }] })
    await expect(auth.connect()).rejects.toMatchObject({ code: 'auth-cancelled' })
    expect(auth.isConnected()).toBe(false)
  })

  it('maps popup closure to auth-cancelled', async () => {
    const { auth } = setup({ steps: [{ error: { type: 'popup_closed' } }] })
    await expect(auth.connect()).rejects.toMatchObject({ code: 'auth-cancelled' })
  })

  it('rejects a missing client ID before loading Google', async () => {
    const { auth, prompts } = setup({ steps: [token()], clientId: '' })
    await expect(auth.connect()).rejects.toMatchObject({ code: 'not-configured' })
    expect(prompts).toHaveLength(0)
  })

  it('keeps the connection when the profile request fails', async () => {
    const { auth } = setup({
      steps: [token()],
      fetchImpl: vi.fn(async () => {
        throw new TypeError('offline')
      }) as unknown as typeof fetch,
    })
    const profile = await auth.connect()
    expect(profile.email).toBeNull()
    expect(auth.isConnected()).toBe(true)
  })

  it('reports a missing access token as an auth failure', async () => {
    const { auth } = setup({ steps: [{ response: { expires_in: 3600 } }] })
    await expect(auth.connect()).rejects.toMatchObject({ code: 'auth-failed' })
  })

  it('clears the session and profile on disconnect', async () => {
    const { auth, prompts } = setup({ steps: [token(), token()] })
    await auth.connect()
    expect(auth.getProfile()?.email).toBe('user@gmail.com')

    auth.disconnect()
    expect(auth.isConnected()).toBe(false)
    expect(auth.getProfile()).toBeNull()

    expect(await auth.getAccessToken()).toBe('token-3600')
    expect(prompts).toEqual(['select_account', ''])
  })

  it('propagates script loading failures as Google Drive errors', async () => {
    const auth = new GoogleAuth({
      clientId: 'client',
      loadScript: async () => {
        throw new GoogleDriveError('network')
      },
    })
    await expect(auth.connect()).rejects.toMatchObject({ code: 'network' })
  })
})
