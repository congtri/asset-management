import { useState, type FormEvent } from 'react'
import { Icon } from '../components/icons'
import { Button, Field } from '../components/ui'
import { useI18n } from '../i18n'
import { useApp } from '../store/app'

export function UnlockScreen() {
  const { t } = useI18n()
  const { unlock } = useApp()
  const [password, setPassword] = useState('')
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!password) return
    setBusy(true)
    setError(false)
    try {
      const ok = await unlock(password)
      if (!ok) {
        setError(true)
        setPassword('')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="unlock">
      <form className="unlock-card" onSubmit={submit}>
        <span className="unlock-icon">
          <Icon name="lock" size={26} />
        </span>
        <h1>{t('Unlock Asset Ledger')}</h1>
        <p className="muted">{t('Enter your password to decrypt your data.')}</p>

        <Field label={t('Password')} htmlFor="unlock-password">
          <input
            id="unlock-password"
            type="password"
            className="input"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            autoFocus
          />
        </Field>

        {error && <p className="form-error">{t('Wrong password.')}</p>}

        <Button type="submit" loading={busy} disabled={!password}>
          {t('Unlock')}
        </Button>

        <p className="unlock-note muted small">
          {t('Forgot password? Encrypted data cannot be recovered without it.')}
        </p>
      </form>
    </div>
  )
}
