import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '../components/icons'
import { Badge, Button, Segmented } from '../components/ui'
import { formatMoney } from '../domain/money'
import { GROUP_META, type AssetGroup } from '../domain/types'
import { useI18n } from '../i18n'
import { useApp } from '../store/app'

const PREVIEW: Array<{ group: AssetGroup; share: number }> = [
  { group: 'cash', share: 0.18 },
  { group: 'savings', share: 0.32 },
  { group: 'stocks', share: 0.24 },
  { group: 'gold', share: 0.14 },
  { group: 'realEstate', share: 0.12 },
]

export function WelcomePage() {
  const { t, locale, setLocale } = useI18n()
  const { saveSettings } = useApp()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)

  const finish = async (destination: string) => {
    setBusy(true)
    await saveSettings({ onboardingComplete: true })
    navigate(destination, { replace: true })
  }

  return (
    <div className="welcome">
      <header className="welcome-top">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="brand-name">Asset Ledger</span>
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
      </header>

      <main className="welcome-main">
        <div className="welcome-copy">
          <Badge tone="gold">{t('Offline-first personal finance')}</Badge>
          <h1 className="welcome-title">{t('Your net worth, in one quiet place.')}</h1>
          <p className="welcome-lead">
            {t(
              'Track cash, savings, stocks, gold and property. Capture each quarter, see what moved your net worth, and keep an encrypted backup you own.',
            )}
          </p>

          <ul className="welcome-features">
            <li>
              <span className="welcome-feature-icon">
                <Icon name="wallet" size={18} />
              </span>
              <div>
                <strong>{t('One clear total')}</strong>
                <p className="muted">
                  {t('Every asset in VND, grouped the way you think about it.')}
                </p>
              </div>
            </li>
            <li>
              <span className="welcome-feature-icon">
                <Icon name="chart" size={18} />
              </span>
              <div>
                <strong>{t('Quarterly clarity')}</strong>
                <p className="muted">
                  {t('Snapshots and a bridge that separates savings from valuation.')}
                </p>
              </div>
            </li>
            <li>
              <span className="welcome-feature-icon">
                <Icon name="shield" size={18} />
              </span>
              <div>
                <strong>{t('Private by default')}</strong>
                <p className="muted">
                  {t('No account, no server. Backups are files you control.')}
                </p>
              </div>
            </li>
          </ul>

          <div className="welcome-actions">
            <Button icon="plus" onClick={() => void finish('/assets')} loading={busy}>
              {t('Add my first asset')}
            </Button>
            <Button variant="ghost" onClick={() => void finish('/')}>
              {t('Explore overview')}
            </Button>
          </div>
          <p className="welcome-note muted small">
            {t('Data stays on this device. Set up encrypted backups any time in Settings.')}
          </p>
        </div>

        <div className="welcome-preview" aria-hidden="true">
          <p className="eyebrow">{t('Net worth')}</p>
          <div className="preview-value num">{formatMoney(1_284_000_000, locale)}</div>
          <div className="preview-delta">
            <Icon name="arrowUpRight" size={16} />
            {formatMoney(42_500_000, locale)}
            <span>{t('this quarter')}</span>
          </div>
          <div className="preview-bar">
            {PREVIEW.map(({ group, share }) => (
              <span
                key={group}
                style={{ width: `${share * 100}%`, background: GROUP_META[group].color }}
              />
            ))}
          </div>
          <div className="preview-legend">
            {(['cash', 'savings', 'stocks', 'gold'] as const).map((group) => (
              <span key={group}>
                <i style={{ background: GROUP_META[group].color }} />
                {t(GROUP_META[group].label)}
              </span>
            ))}
          </div>
          <div className="preview-foot">
            <div>
              <span>{t('This quarter')}</span>
              <strong className="num">{formatMoney(3_120_000, locale)}</strong>
            </div>
            <div>
              <span>{t('Savings')}</span>
              <strong className="num">{formatMoney(8_450_000, locale)}</strong>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
