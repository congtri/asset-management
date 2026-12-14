/** Drive scope limited to files and folders this app creates. */
export const GOOGLE_DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

/**
 * `openid email` are non-Drive scopes used only to show which Google account
 * is connected. No additional Drive data becomes accessible.
 */
export const DEFAULT_GOOGLE_SCOPES = `openid email ${GOOGLE_DRIVE_FILE_SCOPE}`

export const DEFAULT_APP_FOLDER_NAME = 'Asset Ledger'

export const BACKUP_FOLDER_NAME = 'backups'
export const EXPORT_FOLDER_NAME = 'exports'

export interface GoogleDriveClientConfig {
  clientId: string
  appFolderName: string
  scopes: string
}

function readEnv(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeScopes(value: string): string {
  const scopes = value.split(/\s+/).filter(Boolean)
  if (!scopes.includes(GOOGLE_DRIVE_FILE_SCOPE)) scopes.push(GOOGLE_DRIVE_FILE_SCOPE)
  return [...new Set(scopes)].join(' ')
}

/**
 * OAuth client configuration is supplied at build time. A client secret is
 * never needed for the GIS token flow and must not be added here.
 */
export function getGoogleDriveClientConfig(): GoogleDriveClientConfig {
  const env = import.meta.env
  return {
    clientId: readEnv(env.VITE_GOOGLE_CLIENT_ID),
    appFolderName: readEnv(env.VITE_GOOGLE_DRIVE_FOLDER_NAME) || DEFAULT_APP_FOLDER_NAME,
    scopes: normalizeScopes(readEnv(env.VITE_GOOGLE_OAUTH_SCOPES) || DEFAULT_GOOGLE_SCOPES),
  }
}
