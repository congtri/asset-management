import { BackupError } from '../domain/backup'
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
