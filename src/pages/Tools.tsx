import { Link } from 'react-router-dom'
import { Card, PageHeader } from '../components/ui'
import { Icon } from '../components/icons'
import { useI18n } from '../i18n'

export function ToolsPage() {
  const { t } = useI18n()

  return (
    <>
      <PageHeader
        title={t('Tools')}
        subtitle={t('Investment tools that run on this device.')}
      />

      <div className="tool-card-grid">
        <Link className="tool-card" to="/tools/pre-earnings">
          <span className="tool-card-icon">
            <Icon name="tools" size={22} />
          </span>
          <span className="tool-card-body">
            <strong>{t('Pre-earnings simulator')}</strong>
            <span>
              {t(
                'Size a trim before earnings, stress-test the result and reconcile the plan with actual prices.',
              )}
            </span>
          </span>
          <span className="tool-card-open">{t('Open tool')}</span>
        </Link>
        <Link className="tool-card" to="/tools/trade-journal">
          <span className="tool-card-icon">
            <Icon name="pulse" size={22} />
          </span>
          <span className="tool-card-body">
            <strong>{t('Stock trade journal')}</strong>
            <span>{t('Log stock fills, compare execution with your plan, and track realized P&L.')}</span>
          </span>
          <span className="tool-card-open">{t('Open tool')}</span>
        </Link>
        <Link className="tool-card" to="/tools/portfolio-risk">
          <span className="tool-card-icon">
            <Icon name="chart" size={22} />
          </span>
          <span className="tool-card-body">
            <strong>{t('Portfolio concentration and stress test')}</strong>
            <span>{t('Analyze stock concentration by ticker and sector, and simulate price changes.')}</span>
          </span>
          <span className="tool-card-open">{t('Open tool')}</span>
        </Link>
        <Link className="tool-card" to="/tools/portfolio-planner">
          <span className="tool-card-icon">
            <Icon name="chart" size={22} />
          </span>
          <span className="tool-card-body">
            <strong>{t('Portfolio planner')}</strong>
            <span>
              {t(
                'Plan how investable assets could reach a target net worth under explicit assumptions.',
              )}
            </span>
          </span>
          <span className="tool-card-open">{t('Open tool')}</span>
        </Link>
        <Link className="tool-card" to="/tools/gold-prices">

          <span className="tool-card-icon">
            <Icon name="chart" size={22} />
          </span>
          <span className="tool-card-body">
            <strong>{t('Gold prices')}</strong>
            <span>{t('Buy and sell prices for gold bars and rings, converted by weight.')}</span>
          </span>
          <span className="tool-card-open">{t('Open tool')}</span>
        </Link>
      </div>

      <Card>
        <p className="muted small">
          {t(
            'The toolkit runs entirely in your browser. Nothing is uploaded and the inputs are saved on this device.',
          )}
        </p>
      </Card>
    </>
  )
}
