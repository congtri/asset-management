import { useEffect, useMemo, useState } from 'react'
import type { EncryptionSettings, GoogleDriveConfigRecord } from '../domain/types'
import { formatDateTime } from '../domain/periods'
import { inspectBackup } from '../lib/backupService'
import { backupToGoogleDrive } from '../lib/cloudBackup'
import { downloadText } from '../lib/download'
import { googleDriveErrorMessage } from '../lib/errors'
import {
  getGoogleDriveService,
  type RemoteBackupFile,
} from '../services/google-drive'
import { useI18n } from '../i18n'
import { useToast } from './toast'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  InlineNotice,
  Modal,
  Segmented,
} from './ui'

export interface DriveRestoreCandidate {
  name: string
  text: string
  encrypted: boolean
  exportedAt: string
}

interface GoogleDriveBackupCardProps {
  encryptionKey: CryptoKey | null
  encryption: EncryptionSettings | null
  onRestore: (candidate: DriveRestoreCandidate) => void
}

type BusyAction = 'connect' | 'backup' | 'disconnect' | 'retention' | null

const RETENTION_OPTIONS = [0, 10, 30] as const

function formatFileSize(size: number | null): string {
  if (size === null || !Number.isFinite(size) || size < 0) return '—'
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function formattedDate(value: string | null, locale: 'vi'): string {
  if (!value) return '—'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return '—'
  return formatDateTime(value, locale)
}

/**
 * Google Drive backup section for Settings. All provider details stay in the
 * google-drive service; this component only renders state and user actions.
 */
export function GoogleDriveBackupCard({
  encryptionKey,
  encryption,
  onRestore,
}: GoogleDriveBackupCardProps) {
  const { t, locale } = useI18n()
  const { showToast } = useToast()
  const service = useMemo(() => getGoogleDriveService(), [])

  const [config, setConfig] = useState<GoogleDriveConfigRecord | null | undefined>(undefined)
  const [busy, setBusy] = useState<BusyAction>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [online, setOnline] = useState(
    () => typeof navigator === 'undefined' || navigator.onLine,
  )

  const [remoteOpen, setRemoteOpen] = useState(false)
  const [remoteLoading, setRemoteLoading] = useState(false)
  const [remoteError, setRemoteError] = useState<string | null>(null)
  const [files, setFiles] = useState<RemoteBackupFile[] | null>(null)
  const [fileBusy, setFileBusy] = useState<{
    id: string
    action: 'download' | 'restore'
  } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<RemoteBackupFile | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [disconnectOpen, setDisconnectOpen] = useState(false)

  const configured = service.isConfigured()

  useEffect(() => {
    let cancelled = false
    service
      .getConfig()
      .then((value) => {
        if (!cancelled) setConfig(value)
      })
      .catch(() => {
        if (!cancelled) setConfig(null)
      })
    return () => {
      cancelled = true
    }
  }, [service])

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  const reportError = (caught: unknown) => {
    const message = googleDriveErrorMessage(caught, t)
    setError(message || null)
    if (message) showToast(message, 'error')
  }

  const connect = async () => {
    setBusy('connect')
    setError(null)
    setStatus(t('Waiting for Google sign-in…'))
    try {
      const next = await service.connect()
      setConfig(next)
      showToast(
        next.accountEmail
          ? t('Google Drive connected as {email}', { email: next.accountEmail })
          : t('Google Drive connected'),
      )
    } catch (caught) {
      reportError(caught)
    } finally {
      setBusy(null)
      setStatus(null)
    }
  }

  const runBackup = async () => {
    if (!online) return
    setBusy('backup')
    setError(null)
    setStatus(t('Uploading to Google Drive…'))
    try {
      const result = await backupToGoogleDrive(service, { key: encryptionKey, encryption })
      setConfig(result.config)
      const extra =
        result.pruned.length > 0
          ? ` · ${t('Pruned {count} old Google Drive backups', { count: result.pruned.length })}`
          : ''
      showToast(t('Backup uploaded to Google Drive: {name}', { name: result.name }) + extra)
      if (remoteOpen) await loadFiles()
    } catch (caught) {
      reportError(caught)
    } finally {
      setBusy(null)
      setStatus(null)
    }
  }

  const loadFiles = async () => {
    setRemoteLoading(true)
    setRemoteError(null)
    try {
      const list = await service.listBackups()
      setFiles(list)
      const next = await service.getConfig()
      if (next) setConfig(next)
    } catch (caught) {
      const message = googleDriveErrorMessage(caught, t)
      setRemoteError(message || t('Could not load Google Drive backups.'))
    } finally {
      setRemoteLoading(false)
    }
  }

  const openBackups = () => {
    setRemoteOpen(true)
    setFiles(null)
    void loadFiles()
  }

  const downloadFile = async (file: RemoteBackupFile) => {
    setFileBusy({ id: file.id, action: 'download' })
    setError(null)
    try {
      const text = await service.downloadBackup(file.id)
      downloadText(file.name, text)
      showToast(t('Downloaded {name}', { name: file.name }))
    } catch (caught) {
      reportError(caught)
    } finally {
      setFileBusy(null)
    }
  }

  const restoreFile = async (file: RemoteBackupFile) => {
    setFileBusy({ id: file.id, action: 'restore' })
    setError(null)
    try {
      const text = await service.downloadBackup(file.id)
      const info = inspectBackup(text)
      setRemoteOpen(false)
      onRestore({ name: file.name, text, ...info })
    } catch (caught) {
      reportError(caught)
    } finally {
      setFileBusy(null)
    }
  }

  const runDelete = async () => {
    if (!deleteTarget) return
    setDeleteBusy(true)
    try {
      await service.deleteBackup(deleteTarget.id)
      setDeleteTarget(null)
      showToast(t('Backup deleted from Google Drive'))
      await loadFiles()
    } catch (caught) {
      reportError(caught)
    } finally {
      setDeleteBusy(false)
    }
  }

  const disconnect = async () => {
    setBusy('disconnect')
    try {
      await service.disconnect()
      setConfig(null)
      setFiles(null)
      setDisconnectOpen(false)
      showToast(t('Google Drive disconnected. Cloud backups were not deleted.'), 'info')
    } catch (caught) {
      reportError(caught)
    } finally {
      setBusy(null)
    }
  }

  const changeRetention = async (value: string) => {
    const limit = Number(value)
    setBusy('retention')
    setError(null)
    try {
      const next = await service.setRetentionLimit(limit)
      setConfig(next)
    } catch (caught) {
      reportError(caught)
    } finally {
      setBusy(null)
    }
  }

  const connected = Boolean(config?.connected)

  return (
    <>
      <Card
        title={t('Cloud backup')}
        subtitle={t('Optional Google Drive storage for backup files.')}
        actions={<Badge tone="neutral">{t('Google Drive')}</Badge>}
      >
        {!configured && (
          <>
            <InlineNotice tone="warning">
              {t('Google Drive is not configured for this build.')}
            </InlineNotice>
            <p className="muted small drive-dev-note">
              <code>VITE_GOOGLE_CLIENT_ID</code>
            </p>
          </>
        )}

        {!online && (
          <InlineNotice tone="warning">
            {t('You are offline. Google Drive actions need a network connection.')}
          </InlineNotice>
        )}

        {error && <InlineNotice tone="danger">{error}</InlineNotice>}

        {config === undefined ? (
          <p className="muted small" role="status">
            {t('Loading…')}
          </p>
        ) : connected && config ? (
          <>
            <div className="settings-row">
              <div>
                <strong>{t('Google Drive')}</strong>
                <p className="muted small">
                  {config.accountEmail
                    ? t('Connected as {email}', { email: config.accountEmail })
                    : t('Connected')}
                </p>
              </div>
              <Badge tone="accent">{t('Connected')}</Badge>
            </div>

            <div className="settings-meta">
              <span>
                {t('Account')}: {config.accountEmail ?? t('Google account')}
              </span>
              <span>
                {t('Storage folder')}: {config.rootFolderName}
              </span>
              <span>
                {t('Last backup')}:{' '}
                {config.lastBackupAt
                  ? formatDateTime(config.lastBackupAt, locale)
                  : t('Never')}
              </span>
              <span>
                {t('Last sync')}:{' '}
                {config.lastSyncAt ? formatDateTime(config.lastSyncAt, locale) : t('Never')}
              </span>
            </div>

            <div className="button-row">
              <Button
                className="backup-action"
                icon="upload"
                onClick={() => void runBackup()}
                loading={busy === 'backup'}
                disabled={!configured || !online || busy !== null}
              >
                {t('Back up to Google Drive')}
              </Button>
              <Button
                className="backup-action"
                variant="soft"
                icon="folder"
                onClick={openBackups}
                disabled={!configured || !online || busy !== null}
              >
                {t('View backups')}
              </Button>
              <Button
                variant="ghost"
                icon="refresh"
                onClick={() => void connect()}
                loading={busy === 'connect'}
                disabled={!configured || !online || busy !== null}
              >
                {t('Reconnect')}
              </Button>
            </div>

            {status && (
              <p className="muted small" role="status">
                {status}
              </p>
            )}

            <div className="settings-row">
              <div>
                <strong>{t('Retention')}</strong>
                <p className="muted small">
                  {t(
                    'Retention applies after the next upload. Pinned backups are never deleted.',
                  )}
                </p>
              </div>
              <Segmented
                value={String(config.retentionLimit)}
                options={RETENTION_OPTIONS.map((limit) => ({
                  value: String(limit),
                  label:
                    limit === 0 ? t('Keep all') : t('Keep {count}', { count: limit }),
                }))}
                onChange={(value) => void changeRetention(value)}
                ariaLabel={t('Retention')}
              />
            </div>
            {busy === 'retention' && (
              <p className="muted small" role="status">
                {t('Saving…')}
              </p>
            )}

            <p className="muted small">
              {t(
                'The app creates its own folder and only manages files it created. Cloud backups are optional; local data stays the source of truth.',
              )}
            </p>

            <div className="settings-divider" />

            <Button
              variant="danger"
              icon="trash"
              onClick={() => setDisconnectOpen(true)}
              loading={busy === 'disconnect'}
              disabled={busy !== null}
            >
              {t('Disconnect')}
            </Button>
            <p className="muted small drive-disconnect-note">
              {t('Disconnecting keeps all cloud backup files in your Google Drive.')}
            </p>
          </>
        ) : (
          <>
            <div className="settings-row">
              <div>
                <strong>{t('Google Drive')}</strong>
                <p className="muted small">
                  {t('Connect your Google Account to store backups in Google Drive.')}
                </p>
              </div>
              <Badge tone="neutral">{t('Not connected')}</Badge>
            </div>

            <div className="button-row">
              <Button
                className="backup-action"
                icon="upload"
                onClick={() => void connect()}
                loading={busy === 'connect'}
                disabled={!configured || !online || busy !== null}
              >
                {t('Connect Google Drive')}
              </Button>
            </div>

            {status && (
              <p className="muted small" role="status">
                {status}
              </p>
            )}

            <p className="muted small">
              {t(
                'The app creates its own folder inside your Google Drive. Only files created by this app are visible and managed.',
              )}
            </p>
          </>
        )}
      </Card>

      <Modal
        open={remoteOpen}
        title={t('Google Drive backups')}
        onClose={() => setRemoteOpen(false)}
        size="lg"
        footer={
          <Button variant="ghost" onClick={() => setRemoteOpen(false)}>
            {t('Close')}
          </Button>
        }
      >
        {remoteLoading && (
          <p className="muted" role="status">
            {t('Loading backups…')}
          </p>
        )}

        {!remoteLoading && remoteError && (
          <div className="form">
            <InlineNotice tone="danger">{remoteError}</InlineNotice>
            <Button variant="soft" icon="refresh" onClick={() => void loadFiles()}>
              {t('Try again')}
            </Button>
          </div>
        )}

        {!remoteLoading && !remoteError && files && files.length === 0 && (
          <div className="drive-empty">
            <strong>{t('No backups on Google Drive yet')}</strong>
            <p className="muted small">
              {t('Upload a backup to see it here.')}
            </p>
          </div>
        )}

        {!remoteLoading && files && files.length > 0 && (
          <ul className="drive-backup-list">
            {files.map((file) => (
              <li key={file.id} className="drive-backup-row">
                <div className="drive-backup-main">
                  <strong className="drive-backup-name">{file.name}</strong>
                  <div className="drive-backup-meta">
                    <span>{formattedDate(file.modifiedAt ?? file.createdAt, locale)}</span>
                    <span>{formatFileSize(file.size)}</span>
                    <Badge tone={file.encrypted ? 'accent' : 'neutral'}>
                      {t(file.encrypted ? 'Encrypted' : 'Not encrypted')}
                    </Badge>
                  </div>
                </div>
                <div className="drive-backup-actions">
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="download"
                    onClick={() => void downloadFile(file)}
                    loading={fileBusy?.id === file.id && fileBusy.action === 'download'}
                    disabled={fileBusy !== null}
                  >
                    {t('Download')}
                  </Button>
                  <Button
                    size="sm"
                    variant="soft"
                    icon="restore"
                    onClick={() => void restoreFile(file)}
                    loading={fileBusy?.id === file.id && fileBusy.action === 'restore'}
                    disabled={fileBusy !== null}
                  >
                    {t('Restore')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="trash"
                    onClick={() => setDeleteTarget(file)}
                    disabled={fileBusy !== null}
                  >
                    {t('Delete')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('Delete this Google Drive backup?')}
        body={
          <p>
            {t(
              'Only this backup file is removed from Google Drive. Local data is not changed.',
            )}
          </p>
        }
        confirmLabel={t('Delete')}
        cancelLabel={t('Cancel')}
        onConfirm={() => void runDelete()}
        onClose={() => setDeleteTarget(null)}
        busy={deleteBusy}
      />

      <ConfirmDialog
        open={disconnectOpen}
        title={t('Disconnect Google Drive?')}
        body={
          <p>
            {t(
              'Cloud backup files stay in your Google Drive. You can reconnect later.',
            )}
          </p>
        }
        confirmLabel={t('Disconnect')}
        cancelLabel={t('Cancel')}
        onConfirm={() => void disconnect()}
        onClose={() => setDisconnectOpen(false)}
        busy={busy === 'disconnect'}
      />
    </>
  )
}
