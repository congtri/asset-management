export type GoogleDriveErrorCode =
  | 'not-configured'
  | 'not-connected'
  | 'auth-required'
  | 'auth-cancelled'
  | 'auth-failed'
  | 'permission-denied'
  | 'file-not-found'
  | 'invalid-backup'
  | 'invalid-response'
  | 'rate-limited'
  | 'api-unavailable'
  | 'network'
  | 'offline'
  | 'unknown'

export interface GoogleDriveErrorOptions {
  message?: string
  status?: number
  reason?: string
  retryAfterMs?: number
  cause?: unknown
}

/**
 * A single error type for the whole integration. Services translate provider
 * and network failures into these codes; the UI maps codes to Vietnamese.
 */
export class GoogleDriveError extends Error {
  readonly code: GoogleDriveErrorCode
  readonly status?: number
  readonly reason?: string
  readonly retryAfterMs?: number

  constructor(code: GoogleDriveErrorCode, options: GoogleDriveErrorOptions = {}) {
    super(options.message ?? code, options.cause === undefined ? undefined : { cause: options.cause })
    this.name = 'GoogleDriveError'
    this.code = code
    this.status = options.status
    this.reason = options.reason
    this.retryAfterMs = options.retryAfterMs
  }
}

export function isGoogleDriveError(error: unknown): error is GoogleDriveError {
  return error instanceof GoogleDriveError
}
