import { useEffect, useState, type ReactNode } from 'react'
import { APP_VERSION } from '../appVersion'
import { useI18n } from '../i18n'
import { dismissPwaUpdate, registerPwaUpdates, type PwaUpdate } from '../pwa'
import { Button } from './ui'

export function PwaUpdateProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const [update, setUpdate] = useState<PwaUpdate | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [updating, setUpdating] = useState(false)

  useEffect(
    () =>
      registerPwaUpdates({
        onUpdateAvailable: (nextUpdate) => {
          setError(null)
          setUpdate(nextUpdate)
        },
        onError: () => setError(t('Could not check for app updates.')),
      }),
    [t],
  )

  const updateNow = async () => {
    if (!update || updating) return
    setUpdating(true)
    setError(null)

    try {
      await update.activate()
      window.location.reload()
    } catch {
      setError(t('Could not install the app update.'))
      setUpdating(false)
    }
  }

  const postpone = () => {
    if (!update) return

    try {
      dismissPwaUpdate(update.id)
      setUpdate(null)
      setError(null)
    } catch {
      setError(t('Could not postpone the app update.'))
    }
  }

  const dismissError = () => setError(null)

  return (
    <>
      {children}
      {update && (
        <section className="pwa-update-banner" role="status" aria-live="polite">
          <div>
            <strong>{t('A new version is available')}</strong>
            <p className="pwa-update-version">
              {t('Version {version} - build {build}', {
                version: APP_VERSION,
                build: update.build,
              })}
            </p>
            <p>{t('Update now to use the latest version of Asset Ledger.')}</p>
            {error && <p className="pwa-update-error">{error}</p>}
          </div>
          <div className="pwa-update-actions">
            <Button variant="primary" loading={updating} onClick={updateNow}>
              {t('Update now')}
            </Button>
            <Button variant="ghost" disabled={updating} onClick={postpone}>
              {t('Later')}
            </Button>
          </div>
        </section>
      )}
      {!update && error && (
        <section className="pwa-update-banner is-error" role="alert">
          <div>
            <strong>{t('App update unavailable')}</strong>
            <p>{error}</p>
          </div>
          <div className="pwa-update-actions">
            <Button variant="ghost" onClick={dismissError}>
              {t('Dismiss')}
            </Button>
          </div>
        </section>
      )}
    </>
  )
}
