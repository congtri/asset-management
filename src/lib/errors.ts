import { BackupError } from '../domain/backup'
import { GoogleDriveError } from '../services/google-drive'
import type { Translate } from '../i18n'

export function backupErrorMessage(error: unknown, t: Translate): string {
  if (error instanceof BackupError) {
    switch (error.code) {
      case 'not-a-backup':
        return t('This is not a valid backup file.')
      case 'unsupported-version':
        return t('This backup version is not supported.')
      case 'invalid-data':
        return t('The backup file is damaged or incomplete.')
      case 'wrong-password':
        return t('Wrong password. The backup could not be decrypted.')
      case 'password-required':
        return t('This backup is encrypted. Enter its password.')
      case 'empty-database':
        return t('The database is empty. There is nothing to back up.')
      case 'folder-permission':
        return t('Folder permission was denied.')
    }
  }
  if (error instanceof DOMException && error.name === 'AbortError') {
    return ''
  }
  return t('Something went wrong. Please try again.')
}

export function googleDriveErrorMessage(error: unknown, t: Translate): string {
  if (error instanceof BackupError) return backupErrorMessage(error, t)
  if (error instanceof GoogleDriveError) {
    switch (error.code) {
      case 'not-configured':
        return t('Google Drive is not configured for this build.')
      case 'not-connected':
        return t('Google Drive is not connected.')
      case 'auth-cancelled':
        return t('Google sign-in was cancelled.')
      case 'auth-required':
        return t('Google Drive access expired. Reconnect Google Drive.')
      case 'auth-failed':
        return t('Google sign-in failed. Try again.')
      case 'permission-denied':
        return t('Google Drive permission was denied.')
      case 'file-not-found':
        return t('The file was not found in the app folder.')
      case 'invalid-backup':
        return t('This is not a valid backup file.')
      case 'invalid-response':
        return t('Google Drive returned an invalid response.')
      case 'rate-limited':
        return t('Google Drive rate limit reached. Try again in a moment.')
      case 'api-unavailable':
        return t('Google Drive is unavailable. Try again later.')
      case 'offline':
        return t('You are offline. Google Drive actions need a network connection.')
      case 'network':
        return t('No network connection.')
      case 'unknown':
        return t('Something went wrong. Please try again.')
    }
  }
  if (error instanceof DOMException && error.name === 'AbortError') {
    return ''
  }
  return t('Something went wrong. Please try again.')
}
