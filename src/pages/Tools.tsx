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
