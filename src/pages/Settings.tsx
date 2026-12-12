import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useToast } from '../components/toast'
import { APP_VERSION } from '../appVersion'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Field,
  InlineNotice,
  Modal,
  PageHeader,
  Segmented,
} from '../components/ui'
import {
  clearBackupHandle,
  dataCounts,
  deleteAllData,
  loadBackupHandle,
  saveBackupHandle,
} from '../db/db'
import { formatDateTime } from '../domain/periods'
import type { ThemeMode } from '../domain/types'
import { useI18n } from '../i18n'
import { createBackup, inspectBackup, restoreBackup } from '../lib/backupService'
import { backupErrorMessage } from '../lib/errors'
import {
  deleteUnencryptedBackups,
  ensureFolderPermission,
  folderPermissionState,
  listBackupNames,
  pickBackupFolder,
  pruneBackupFolder,
  supportsFolderBackup,
} from '../lib/folder'
import { useApp } from '../store/app'

interface RestoreCandidate {
  name: string
  text: string
  encrypted: boolean
  exportedAt: string
}

export function SettingsPage() {
  const { t, locale, setLocale } = useI18n()
  const { settings, key, saveSettings, enableEncryption, disableEncryption, changePassword } =
    useApp()
  const { showToast } = useToast()
  const counts = useLiveQuery(() => dataCounts(), [], {
    assets: 0,
    liabilities: 0,
    activities: 0,
    snapshots: 0,
    quotes: 0,
    tradeFills: 0,
  })

  const [folder, setFolder] = useState<FileSystemDirectoryHandle | null>(null)
  const [permission, setPermission] = useState<PermissionState | 'unknown'>('unknown')
  const [backupBusy, setBackupBusy] = useState(false)
  const [pinnedOpen, setPinnedOpen] = useState(false)
  const [pinnedLabel, setPinnedLabel] = useState('')
  const [pruneOpen, setPruneOpen] = useState(false)
  const [pruneBusy, setPruneBusy] = useState(false)
  const [unencryptedOpen, setUnencryptedOpen] = useState(false)
  const [unencryptedCount, setUnencryptedCount] = useState(0)
  const [unencryptedBusy, setUnencryptedBusy] = useState(false)

  const [restoreCandidate, setRestoreCandidate] = useState<RestoreCandidate | null>(null)
  const [restorePassword, setRestorePassword] = useState('')
  const [restoreOpen, setRestoreOpen] = useState(false)
  const [restoreBusy, setRestoreBusy] = useState(false)
  const [restoreError, setRestoreError] = useState<string | null>(null)

  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteText, setDeleteText] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)

  const [enablePassword, setEnablePassword] = useState('')
  const [enableConfirm, setEnableConfirm] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newConfirm, setNewConfirm] = useState('')
  const [disablePassword, setDisablePassword] = useState('')
  const [encryptBusy, setEncryptBusy] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const folderSupported = supportsFolderBackup()
  const encrypted = Boolean(settings?.encryption)

  useEffect(() => {
    let cancelled = false
    loadBackupHandle()
      .then(async (handle) => {
        if (cancelled || !handle) return
        setFolder(handle)
        setPermission(await folderPermissionState(handle))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const reportError = (error: unknown) => {
    const message = backupErrorMessage(error, t)
    if (message) showToast(message, 'error')
  }

  const chooseFolder = async () => {
    if (!folderSupported) {
      showToast(t('Folder backup needs a Chromium browser. Backups will download instead.'), 'error')
      return
    }
    try {
      const handle = await pickBackupFolder()
      const granted = await ensureFolderPermission(handle)
      if (!granted) {
        showToast(t('Folder permission was denied.'), 'error')
        return
      }
      await saveBackupHandle(handle)
      setFolder(handle)
      setPermission('granted')
      showToast(t('Backup folder connected: {name}', { name: handle.name }))
    } catch (error) {
      reportError(error)
    }
  }

  const forgetFolder = async () => {
    await clearBackupHandle()
    setFolder(null)
    setPermission('unknown')
    showToast(t('Backup folder forgotten. Backups will download instead.'), 'info')
  }

  const reconnectFolder = async () => {
    if (!folder) return
    const granted = await ensureFolderPermission(folder)
    setPermission(await folderPermissionState(folder))
    showToast(
      t(granted ? 'Folder reconnected' : 'Folder permission was denied.'),
      granted ? 'success' : 'error',
    )
  }

  const runBackup = async (tag?: string) => {
    setBackupBusy(true)
    try {
      const result = await createBackup({
        tag,
        key,
        encryption: settings?.encryption ?? null,
        folder,
      })
      const base =
        result.destination === 'folder'
          ? t('Backup saved as {name}', { name: result.name })
          : t('Backup downloaded as {name}', { name: result.name })
      const extra =
        result.pruned.length > 0
          ? ` · ${t('Pruned {count} old backups', { count: result.pruned.length })}`
          : ''
      showToast(base + extra)
      if (folder) setPermission(await folderPermissionState(folder))
    } catch (error) {
      reportError(error)
    } finally {
      setBackupBusy(false)
    }
  }

  const createPinned = async () => {
    const label = pinnedLabel.trim() || 'manual'
    setPinnedOpen(false)
    setPinnedLabel('')
    await runBackup(`snapshot-${label}`)
  }

  const runPrune = async () => {
    if (!folder) return
    setPruneBusy(true)
    try {
      const result = await pruneBackupFolder(folder, 30)
      setPruneOpen(false)
      showToast(
        t(
          result.deleted.length > 0 ? 'Deleted {count} old backups' : 'No old backups to prune.',
          { count: result.deleted.length },
        ),
        result.deleted.length > 0 ? 'success' : 'info',
      )
    } catch (error) {
      reportError(error)
    } finally {
      setPruneBusy(false)
    }
  }

  const openDeleteUnencrypted = async () => {
    if (!folder) {
      showToast(t('Choose a backup folder first.'), 'info')
      return
    }
    try {
      const names = await listBackupNames(folder)
      const count = names.filter((name) => !name.endsWith('.enc.json')).length
      if (count === 0) {
        showToast(t('No unencrypted backups found.'), 'info')
        return
      }
      setUnencryptedCount(count)
      setUnencryptedOpen(true)
    } catch (error) {
      reportError(error)
    }
  }

  const runDeleteUnencrypted = async () => {
    if (!folder) return
    setUnencryptedBusy(true)
    try {
      const deleted = await deleteUnencryptedBackups(folder)
      setUnencryptedOpen(false)
      showToast(t('Deleted {count} unencrypted backups.', { count: deleted.length }))
    } catch (error) {
      reportError(error)
    } finally {
      setUnencryptedBusy(false)
    }
  }

  const onFileChosen = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const info = inspectBackup(text)
      setRestoreCandidate({ name: file.name, text, ...info })
      setRestorePassword('')
      setRestoreError(null)
      setRestoreOpen(true)
    } catch (error) {
      reportError(error)
    }
  }

  const runRestore = async () => {
    if (!restoreCandidate) return
    setRestoreBusy(true)
    setRestoreError(null)
    try {
      const result = await restoreBackup({
        text: restoreCandidate.text,
        password: restorePassword || undefined,
        folder,
        key,
        encryption: settings?.encryption ?? null,
      })
      setRestoreOpen(false)
      showToast(
        t('Backup restored: {assets} assets, {liabilities} liabilities, {activities} entries, {snapshots} snapshots, {tradeFills} stock trades.', {
          assets: result.counts.assets,
          liabilities: result.counts.liabilities,
          activities: result.counts.activities,
          snapshots: result.counts.snapshots,
          tradeFills: result.counts.tradeFills,
        }),
      )
      window.setTimeout(() => window.location.reload(), 1200)
    } catch (error) {
      setRestoreError(backupErrorMessage(error, t))
    } finally {
      setRestoreBusy(false)
    }
  }

  const submitEnable = async (event: FormEvent) => {
    event.preventDefault()
    if (enablePassword.length < 8) {
      showToast(t('Use at least 8 characters.'), 'error')
      return
    }
    if (enablePassword !== enableConfirm) {
      showToast(t('Passwords do not match.'), 'error')
      return
    }
    setEncryptBusy(true)
    try {
      await enableEncryption(enablePassword)
      setEnablePassword('')
      setEnableConfirm('')
      showToast(t('Encryption enabled'))
    } catch (error) {
      reportError(error)
    } finally {
      setEncryptBusy(false)
    }
  }

  const submitChange = async (event: FormEvent) => {
    event.preventDefault()
    if (newPassword.length < 8) {
      showToast(t('Use at least 8 characters.'), 'error')
      return
    }
    if (newPassword !== newConfirm) {
      showToast(t('Passwords do not match.'), 'error')
      return
    }
    setEncryptBusy(true)
    try {
      const ok = await changePassword(currentPassword, newPassword)
      if (!ok) {
        showToast(t('Wrong password.'), 'error')
        return
      }
      setCurrentPassword('')
      setNewPassword('')
      setNewConfirm('')
      showToast(t('Password changed'))
    } finally {
      setEncryptBusy(false)
    }
  }

  const submitDisable = async (event: FormEvent) => {
    event.preventDefault()
    setEncryptBusy(true)
    try {
      const ok = await disableEncryption(disablePassword)
      if (!ok) {
        showToast(t('Wrong password.'), 'error')
        return
      }
      setDisablePassword('')
      showToast(t('Encryption disabled'))
    } finally {
      setEncryptBusy(false)
    }
  }

  const runDeleteAll = async () => {
    if (deleteText !== 'DELETE') return
    setDeleteBusy(true)
    try {
      await deleteAllData()
      setDeleteOpen(false)
      setDeleteText('')
      showToast(t('All data deleted.'))
    } finally {
      setDeleteBusy(false)
    }
  }

  const changeBasis = async (value: 'buyBack' | 'market') => {
    await saveSettings({ goldBasis: value })
    showToast(t('Gold basis updated'))
  }

  const changeTheme = async (value: ThemeMode) => {
    await saveSettings({ themeMode: value })
    showToast(t('Theme updated'))
  }

  const permissionLabel =
    permission === 'granted'
      ? t('Granted')
      : permission === 'denied'
        ? t('Denied')
        : t('Needs permission')

  return (
    <>
      <PageHeader
        title={t('Settings')}
        subtitle={t('Preferences, backups, encryption and local data.')}
      />

      <div className="settings-stack">
        <Card
          title={t('Preferences')}
          subtitle={t('Language, theme and valuation')}
          className="preferences-card"
        >
          <div className="settings-row">
            <div>
              <strong>{t('Language')}</strong>
              <p className="muted small">{t('Stored on this device.')}</p>
            </div>
            <Segmented
              value={locale}
              options={[
                { value: 'en', label: t('English') },
                { value: 'vi', label: t('Vietnamese') },
              ]}
              onChange={setLocale}
              ariaLabel={t('Language')}
            />
          </div>

          <div className="settings-row">
            <div>
              <strong>{t('Theme')}</strong>
              <p className="muted small">{t('Choose light, dark or follow your system setting.')}</p>
            </div>
            <Segmented
              value={settings?.themeMode ?? 'system'}
              options={[
                { value: 'system', label: t('System') },
                { value: 'light', label: t('Light') },
                { value: 'dark', label: t('Dark') },
              ]}
              onChange={(value) => void changeTheme(value)}
              ariaLabel={t('Theme')}
            />
          </div>

          <div className="settings-row">
            <div>
              <strong>{t('Gold valuation basis')}</strong>
              <p className="muted small">
                {t(
                  'Shop buy-in is what you receive when you sell. Shop sell-out is what the shop charges. Gain/loss always uses buy-in.',
                )}
              </p>
            </div>
            <Segmented
              value={settings?.goldBasis ?? 'buyBack'}
              options={[
                { value: 'buyBack', label: t('Shop buy-in') },
                { value: 'market', label: t('Shop sell-out') },
              ]}
              onChange={(value) => void changeBasis(value)}
              ariaLabel={t('Gold valuation basis')}
            />
          </div>
        </Card>

        <Card
          title={t('Backups')}
          subtitle={t('Local files you control')}
          actions={<Badge tone="neutral">{folder ? folder.name : t('Downloads')}</Badge>}
        >
          {!folderSupported && (
            <InlineNotice tone="warning">
              {t('Folder backup needs a Chromium browser. Backups will download instead.')}
            </InlineNotice>
          )}

          <div className="settings-row">
            <div>
              <strong>{t('Backup folder')}</strong>
              <p className="muted small">
                {folder
                  ? t('Connected folder: {name}', { name: folder.name })
                  : t('Backups download to your computer unless you choose a folder.')}
              </p>
            </div>
            <div className="row-actions">
              {folder && (
                <Button variant="ghost" size="sm" onClick={() => void reconnectFolder()}>
                  {t('Reconnect')}
                </Button>
              )}
              {folderSupported && (
                <Button variant="soft" size="sm" icon="folder" onClick={() => void chooseFolder()}>
                  {t(folder ? 'Change folder' : 'Choose folder')}
                </Button>
              )}
              {folder && (
                <Button variant="ghost" size="sm" onClick={() => void forgetFolder()}>
                  {t('Forget')}
                </Button>
              )}
            </div>
          </div>

          <div className="settings-meta">
            {folder && (
              <span>
                {t('Permission')}:{' '}
                <Badge tone={permission === 'granted' ? 'accent' : 'gold'}>
                  {permissionLabel}
                </Badge>
              </span>
            )}
            <span>
              {t('Last backup')}:{' '}
              {settings?.lastBackupAt
                ? formatDateTime(settings.lastBackupAt, locale)
                : t('Never')}
            </span>
          </div>

          <div className="button-row">
            <Button
              className="backup-action"
              icon="download"
              onClick={() => void runBackup()}
              loading={backupBusy}
            >
              {t('Back up now')}
            </Button>
            <Button
              className="backup-action"
              variant="soft"
              icon="shield"
              onClick={() => setPinnedOpen(true)}
            >
              {t('Create pinned backup')}
            </Button>
            <Button
              className="backup-action"
              variant="soft"
              icon="upload"
              onClick={() => fileInputRef.current?.click()}
            >
              {t('Restore from file')}
            </Button>
            {folder && (
              <Button variant="ghost" icon="trash" onClick={() => setPruneOpen(true)}>
                {t('Prune old backups')}
              </Button>
            )}
            {folder && encrypted && (
              <Button variant="ghost" icon="trash" onClick={() => void openDeleteUnencrypted()}>
                {t('Delete unencrypted backups')}
              </Button>
            )}
          </div>

          <p className="muted small">
            {t(
              'The newest 30 regular backups are kept. Pinned backups are never pruned. A backup is never written from an empty database.',
            )}
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            onChange={(event) => void onFileChosen(event)}
          />
        </Card>

        <Card
          title={t('Encryption')}
          actions={
            <Badge tone={encrypted ? 'accent' : 'neutral'}>{t(encrypted ? 'On' : 'Off')}</Badge>
          }
        >
          {encrypted ? (
            <>
              <InlineNotice tone="info">
                {t('Backups made from now on are encrypted with this password.')}
              </InlineNotice>
              <p className="muted small">
                {t(
                  'If you lose this password, encrypted data and backups cannot be recovered. Older backups keep the password they were created with.',
                )}
              </p>

              <form className="form" onSubmit={submitChange}>
                <div className="form-grid form-grid-3">
                  <Field label={t('Current password')} htmlFor="current-password">
                    <input
                      id="current-password"
                      type="password"
                      className="input"
                      value={currentPassword}
                      onChange={(event) => setCurrentPassword(event.target.value)}
                      autoComplete="current-password"
                    />
                  </Field>
                  <Field label={t('New password')} htmlFor="new-password">
                    <input
                      id="new-password"
                      type="password"
                      className="input"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      autoComplete="new-password"
                    />
                  </Field>
                  <Field label={t('Confirm password')} htmlFor="new-confirm">
                    <input
                      id="new-confirm"
                      type="password"
                      className="input"
                      value={newConfirm}
                      onChange={(event) => setNewConfirm(event.target.value)}
                      autoComplete="new-password"
                    />
                  </Field>
                </div>
                <Button type="submit" variant="soft" loading={encryptBusy}>
                  {t('Change password')}
                </Button>
              </form>

              <div className="settings-divider" />

              <form className="form" onSubmit={submitDisable}>
                <Field label={t('Current password')} htmlFor="disable-password">
                  <input
                    id="disable-password"
                    type="password"
                    className="input"
                    value={disablePassword}
                    onChange={(event) => setDisablePassword(event.target.value)}
                    autoComplete="current-password"
                  />
                </Field>
                <Button type="submit" variant="danger" loading={encryptBusy}>
                  {t('Disable encryption')}
                </Button>
              </form>
            </>
          ) : (
            <>
              <p className="muted">
                {t('Encrypt backups with a password. The password is never stored.')}
              </p>
              <form className="form" onSubmit={submitEnable}>
                <div className="form-grid">
                  <Field label={t('Password')} htmlFor="enable-password">
                    <input
                      id="enable-password"
                      type="password"
                      className="input"
                      value={enablePassword}
                      onChange={(event) => setEnablePassword(event.target.value)}
                      autoComplete="new-password"
                    />
                  </Field>
                  <Field label={t('Confirm password')} htmlFor="enable-confirm">
                    <input
                      id="enable-confirm"
                      type="password"
                      className="input"
                      value={enableConfirm}
                      onChange={(event) => setEnableConfirm(event.target.value)}
                      autoComplete="new-password"
                    />
                  </Field>
                </div>
                <Button type="submit" loading={encryptBusy}>
                  {t('Enable encryption')}
                </Button>
              </form>
              <p className="muted small">
                {t('You will need this password to unlock the app after a reload.')}
              </p>
            </>
          )}
        </Card>

        <Card title={t('Data')} subtitle={t('Everything is stored in this browser')}>
          <div className="count-grid">
            <div>
              <span>{t('Assets')}</span>
              <strong className="num">{counts.assets}</strong>
            </div>
            <div>
              <span>{t('Liabilities')}</span>
              <strong className="num">{counts.liabilities}</strong>
            </div>
            <div>
              <span>{t('Activity entries')}</span>
              <strong className="num">{counts.activities}</strong>
            </div>
            <div>
              <span>{t('Snapshots')}</span>
              <strong className="num">{counts.snapshots}</strong>
            </div>
            <div>
              <span>{t('Cached quotes')}</span>
              <strong className="num">{counts.quotes}</strong>
            </div>
            <div>
              <span>{t('Stock trade fills')}</span>
              <strong className="num">{counts.tradeFills}</strong>
            </div>
          </div>
          <div className="settings-divider" />
          <Button variant="danger" icon="trash" onClick={() => setDeleteOpen(true)}>
            {t('Delete all data')}
          </Button>
          <p className="muted small data-retention-note">
            {t('This does not remove your encryption setting or backup files.')}
          </p>
        </Card>

        <Card title={t('About')}>
          <dl className="about-list">
            <div>
              <dt>{t('Version')}</dt>
              <dd>{APP_VERSION}</dd>
            </div>
            <div>
              <dt>{t('Price source')}</dt>
              <dd>{t('Gold: vang.today · Stocks: DNSE')}</dd>
            </div>
            <div>
              <dt>{t('Storage')}</dt>
              <dd>{t('On this device')}</dd>
            </div>
          </dl>
          <p className="muted small">
            {t(
              'Asset Ledger is an offline-first PWA. Install it from your browser menu for a full-screen app.',
            )}
          </p>
        </Card>
      </div>

      <Modal
        open={pinnedOpen}
        title={t('Create pinned backup')}
        onClose={() => setPinnedOpen(false)}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPinnedOpen(false)}>
              {t('Cancel')}
            </Button>
            <Button onClick={() => void createPinned()}>{t('Create backup')}</Button>
          </>
        }
      >
        <p className="muted small">
          {t('Pinned backups are never pruned. Give this copy a short label.')}
        </p>
        <Field label={t('Label')} htmlFor="pinned-label" hint={t('Optional')}>
          <input
            id="pinned-label"
            className="input"
            value={pinnedLabel}
            onChange={(event) => setPinnedLabel(event.target.value)}
            placeholder="before-trip"
            autoFocus
          />
        </Field>
      </Modal>

      <Modal
        open={restoreOpen}
        title={t('Restore backup')}
        onClose={() => setRestoreOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRestoreOpen(false)}>
              {t('Cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => void runRestore()}
              loading={restoreBusy}
              disabled={Boolean(restoreCandidate?.encrypted && !restorePassword)}
            >
              {t('Restore')}
            </Button>
          </>
        }
      >
        {restoreCandidate && (
          <div className="form">
            <p>
              <strong>{restoreCandidate.name}</strong>
            </p>
            {restoreCandidate.exportedAt && (
              <p className="muted small">
                {t('Exported {date}', {
                  date: formatDateTime(restoreCandidate.exportedAt, locale),
                })}
              </p>
            )}

            {restoreCandidate.encrypted ? (
              <Field label={t('Backup password')} htmlFor="restore-password">
                <input
                  id="restore-password"
                  type="password"
                  className="input"
                  value={restorePassword}
                  onChange={(event) => setRestorePassword(event.target.value)}
                  autoComplete="off"
                  autoFocus
                />
              </Field>
            ) : (
              <InlineNotice tone="warning">{t('This backup is not encrypted.')}</InlineNotice>
            )}

            <InlineNotice tone="warning">
              {t(
                'Restoring replaces all current data. A pinned pre-restore backup is saved first.',
              )}
            </InlineNotice>

            {restoreCandidate.encrypted && (
              <p className="muted small">
                {t(
                  'This backup keeps its own encryption. After the restore, unlock the app with the backup password.',
                )}
              </p>
            )}

            {settings?.encryption && !restoreCandidate.encrypted && (
              <p className="muted small">{t('Your current encryption setting stays on.')}</p>
            )}

            {restoreError && <p className="form-error">{restoreError}</p>}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={pruneOpen}
        title={t('Prune old backups?')}
        body={
          <p>
            {t(
              'This keeps the newest 30 regular backups and removes older ones. Pinned backups are untouched.',
            )}
          </p>
        }
        confirmLabel={t('Prune')}
        cancelLabel={t('Cancel')}
        onConfirm={() => void runPrune()}
        onClose={() => setPruneOpen(false)}
        busy={pruneBusy}
      />

      <ConfirmDialog
        open={unencryptedOpen}
        title={t('Delete unencrypted backups?')}
        body={
          <p>
            {t(
              'This deletes {count} unencrypted backup files from the folder, including pinned copies.',
              { count: unencryptedCount },
            )}
          </p>
        }
        confirmLabel={t('Delete')}
        cancelLabel={t('Cancel')}
        onConfirm={() => void runDeleteUnencrypted()}
        onClose={() => setUnencryptedOpen(false)}
        busy={unencryptedBusy}
      />

      <Modal
        open={deleteOpen}
        title={t('Delete all data?')}
        onClose={() => setDeleteOpen(false)}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
              {t('Cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => void runDeleteAll()}
              loading={deleteBusy}
              disabled={deleteText !== 'DELETE'}
            >
              {t('Delete everything')}
            </Button>
          </>
        }
      >
        <p>
          {t('This permanently deletes every asset, activity and snapshot on this device.')}
        </p>
        <Field label={t('Type DELETE to confirm')} htmlFor="delete-confirm">
          <input
            id="delete-confirm"
            className="input"
            value={deleteText}
            onChange={(event) => setDeleteText(event.target.value)}
            autoComplete="off"
            autoFocus
          />
        </Field>
      </Modal>
    </>
  )
}
