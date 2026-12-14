import {
  DEFAULT_GOOGLE_SCOPES,
  getGoogleDriveClientConfig,
} from '../config'
import { GoogleDriveError } from '../errors'
import {
  type GoogleOAuth2,
  type GoogleTokenClientConfig,
  type GoogleTokenError,
  type GoogleTokenResponse,
} from './google-gis'

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client'
const USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo'
/** Renew a little before Google expires the token. */
const REFRESH_WINDOW_MS = 60_000

export interface GoogleAccountProfile {
  email: string | null
  name: string | null
}

export interface GoogleAuthSession {
  accessToken: string
  expiresAt: number
  scopes: string[]
}

export interface GoogleAuthLike {
  isConfigured: () => boolean
  isConnected: () => boolean
  getProfile: () => GoogleAccountProfile | null
  connect: () => Promise<GoogleAccountProfile>
  getAccessToken: (options?: { interactive?: boolean }) => Promise<string>
  invalidate: () => void
  disconnect: () => void
}

export interface GoogleAuthOptions {
  clientId?: string
  scopes?: string
  loadScript?: () => Promise<void>
  createTokenClient?: (config: GoogleTokenClientConfig) => GoogleTokenClientLike
  fetchImpl?: typeof fetch
  now?: () => number
  userInfoUrl?: string
}

export interface GoogleTokenClientLike {
  requestAccessToken: (overrides?: { prompt?: string }) => void
}

let scriptPromise: Promise<void> | null = null

function getOAuth2(): GoogleOAuth2 | null {
  if (typeof window === 'undefined') return null
  return window.google?.accounts?.oauth2 ?? null
}

/** Loads GIS on demand so startup and offline use never wait for Google. */
export function loadGoogleIdentityScript(): Promise<void> {
  if (typeof document === 'undefined') {
    return Promise.reject(
      new GoogleDriveError('auth-failed', { message: 'Google Identity Services unavailable' }),
    )
  }
  if (getOAuth2()) return Promise.resolve()
  if (scriptPromise) return scriptPromise

  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-google-gis]')
    const script = existing ?? document.createElement('script')
    const onLoad = () => {
      if (getOAuth2()) resolve()
      else reject(new GoogleDriveError('auth-failed', { message: 'GIS did not initialise' }))
    }
    const onError = () => {
      scriptPromise = null
      reject(new GoogleDriveError('network', { message: 'Could not load Google Identity Services' }))
    }
    script.addEventListener('load', onLoad, { once: true })
    script.addEventListener('error', onError, { once: true })
    if (!existing) {
      script.src = GIS_SCRIPT_URL
      script.async = true
      script.defer = true
      script.dataset.googleGis = 'true'
      document.head.append(script)
    }
  })
  return scriptPromise
}

function base64UrlDecode(value: string): string {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')
  return globalThis.atob(padded)
}

/** Reads the email from a GIS ID token when one is returned. */
export function decodeIdTokenEmail(credential: string): string | null {
  try {
    const payload = JSON.parse(base64UrlDecode(credential.split('.')[1] ?? '')) as unknown
    if (typeof payload !== 'object' || payload === null) return null
    const email = (payload as Record<string, unknown>).email
    return typeof email === 'string' && email.length > 0 ? email : null
  } catch {
    return null
  }
}

function tokenErrorCode(response: GoogleTokenResponse): GoogleDriveError {
  const raw = (response.error ?? '').toLowerCase()
  if (raw === 'access_denied' || raw === 'popup_closed' || raw === 'user_cancel') {
    return new GoogleDriveError('auth-cancelled', {
      message: response.error_description ?? raw,
    })
  }
  if (
    raw === 'interaction_required' ||
    raw === 'login_required' ||
    raw === 'consent_required'
  ) {
    return new GoogleDriveError('auth-required', {
      message: response.error_description ?? raw,
    })
  }
  return new GoogleDriveError('auth-failed', {
    message: response.error_description ?? raw ?? 'Google authentication failed',
  })
}

function popupErrorCode(error: GoogleTokenError): GoogleDriveError {
  const type = (error.type ?? '').toLowerCase()
  if (type === 'popup_closed' || type === 'user_cancel') {
    return new GoogleDriveError('auth-cancelled', { message: error.message ?? type })
  }
  return new GoogleDriveError('auth-failed', { message: error.message ?? type })
}

/**
 * Google Identity Services token flow. Only access tokens are used; there is
 * no client secret and nothing is persisted to storage.
 */
export class GoogleAuth implements GoogleAuthLike {
  readonly clientId: string
  readonly scopes: string
  private readonly loadScript: () => Promise<void>
  private readonly createTokenClient: (config: GoogleTokenClientConfig) => GoogleTokenClientLike
  private readonly fetchImpl: typeof fetch | null
  private readonly now: () => number
  private readonly userInfoUrl: string
  private session: GoogleAuthSession | null = null
  private profile: GoogleAccountProfile | null = null
  private inflight: Promise<GoogleAuthSession> | null = null

  constructor(options: GoogleAuthOptions = {}) {
    const defaults = getGoogleDriveClientConfig()
    this.clientId = options.clientId ?? defaults.clientId
    this.scopes = options.scopes ?? defaults.scopes ?? DEFAULT_GOOGLE_SCOPES
    this.loadScript = options.loadScript ?? loadGoogleIdentityScript
    this.fetchImpl =
      options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null)
    this.now = options.now ?? (() => Date.now())
    this.userInfoUrl = options.userInfoUrl ?? USERINFO_URL
    this.createTokenClient =
      options.createTokenClient ??
      ((config) => {
        const oauth2 = getOAuth2()
        if (!oauth2) {
          throw new GoogleDriveError('auth-failed', {
            message: 'Google Identity Services is not loaded',
          })
        }
        return oauth2.initTokenClient(config)
      })
  }

  isConfigured(): boolean {
    return this.clientId.trim().length > 0
  }

  isConnected(): boolean {
    return this.session !== null && this.session.expiresAt > this.now()
  }

  getProfile(): GoogleAccountProfile | null {
    return this.profile
  }

  async connect(): Promise<GoogleAccountProfile> {
    if (!this.isConfigured()) {
      throw new GoogleDriveError('not-configured', {
        message: 'VITE_GOOGLE_CLIENT_ID is not set',
      })
    }
    // A reconnect may select a different Google account.
    this.profile = null
    const session = await this.requestToken(true)
    await this.loadProfile(session)
    return this.profile ?? { email: null, name: null }
  }

  async getAccessToken(options: { interactive?: boolean } = {}): Promise<string> {
    if (!this.isConfigured()) {
      throw new GoogleDriveError('not-configured', {
        message: 'VITE_GOOGLE_CLIENT_ID is not set',
      })
    }
    if (this.session && this.session.expiresAt - REFRESH_WINDOW_MS > this.now()) {
      return this.session.accessToken
    }

    try {
      const session = await this.requestToken(false)
      await this.loadProfile(session)
      return session.accessToken
    } catch (error) {
      if (options.interactive) {
        const session = await this.requestToken(true)
        await this.loadProfile(session)
        return session.accessToken
      }
      throw error
    }
  }

  invalidate(): void {
    this.session = null
  }

  disconnect(): void {
    const token = this.session?.accessToken
    this.session = null
    this.profile = null
    this.inflight = null
    if (!token) return
    try {
      getOAuth2()?.revoke?.(token)
    } catch {
      // Revocation is best effort; local state is already cleared.
    }
  }

  private requestToken(interactive: boolean): Promise<GoogleAuthSession> {
    if (this.inflight) return this.inflight
    const promise = this.performTokenRequest(interactive).finally(() => {
      this.inflight = null
    })
    this.inflight = promise
    return promise
  }

  private async performTokenRequest(interactive: boolean): Promise<GoogleAuthSession> {
    try {
      await this.loadScript()
    } catch (error) {
      if (error instanceof GoogleDriveError) throw error
      throw new GoogleDriveError('auth-failed', { cause: error })
    }

    const response = await new Promise<GoogleTokenResponse>((resolve, reject) => {
      let settled = false
      const settle = (fn: () => void) => {
        if (settled) return
        settled = true
        fn()
      }
      let client: GoogleTokenClientLike
      try {
        client = this.createTokenClient({
          client_id: this.clientId,
          scope: this.scopes,
          callback: (value) => settle(() => resolve(value)),
          error_callback: (value) => settle(() => reject(popupErrorCode(value))),
        })
      } catch (error) {
        settle(() =>
          reject(
            error instanceof GoogleDriveError
              ? error
              : new GoogleDriveError('auth-failed', { cause: error }),
          ),
        )
        return
      }
      try {
        client.requestAccessToken({ prompt: interactive ? 'select_account' : '' })
      } catch (error) {
        settle(() => reject(new GoogleDriveError('auth-failed', { cause: error })))
      }
    })

    if (response.error) throw tokenErrorCode(response)
    const accessToken = response.access_token
    if (typeof accessToken !== 'string' || accessToken.length === 0) {
      throw new GoogleDriveError('auth-failed', { message: 'Missing access token' })
    }
    const expiresIn = Number(response.expires_in)
    if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
      throw new GoogleDriveError('auth-failed', { message: 'Missing token expiry' })
    }

    const scopes = (response.scope ?? this.scopes)
      .split(/\s+/)
      .map((scope) => scope.trim())
      .filter(Boolean)

    const session: GoogleAuthSession = {
      accessToken,
      expiresAt: this.now() + expiresIn * 1000,
      scopes,
    }
    this.session = session
    return session
  }

  private async loadProfile(session: GoogleAuthSession): Promise<void> {
    if (this.profile?.email) return
    if (!this.fetchImpl) return
    try {
      const response = await this.fetchImpl(this.userInfoUrl, {
        headers: { Authorization: `Bearer ${session.accessToken}` },
      })
      if (!response.ok) return
      const data = (await response.json()) as unknown
      if (typeof data !== 'object' || data === null) return
      const record = data as Record<string, unknown>
      const email = typeof record.email === 'string' ? record.email : null
      const name = typeof record.name === 'string' ? record.name : null
      if (email) this.profile = { email, name }
    } catch {
      // Profile display is optional; folder operations still work.
    }
  }
}

export function createGoogleAuth(options: GoogleAuthOptions = {}): GoogleAuth {
  return new GoogleAuth(options)
}
