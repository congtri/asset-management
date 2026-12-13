import { formatPercent } from '../../domain/money'
import {
  expectedAnnualReturn,
  portfolioVolatility,
} from '../../domain/portfolioAllocation'
import type { PortfolioTemplate } from '../../domain/portfolioTemplates'
import { ASSET_GROUPS } from '../../domain/types'
import { useI18n } from '../../i18n'
import { groupLabel } from './helpers'

export function TemplatePreview({ template }: { template: PortfolioTemplate }) {
  const { t, locale } = useI18n()
  const expected = expectedAnnualReturn(template.allocation, template.assetGroups)
  const volatility = portfolioVolatility(
    template.allocation,
    template.assetGroups,
    template.correlations,
  )
  const pct = (label: string) => `${label} (%)`

  return (
    <div className="planner-template-preview">
      <p className="planner-template-summary">{t(template.summaryKey)}</p>

      <dl className="planner-metric-row">
        <div>
          <dt>{pct(t('Expected annual return'))}</dt>
          <dd className="num">{expected === null ? '—' : formatPercent(expected, locale)}</dd>
        </div>
        <div>
          <dt>{pct(t('Portfolio volatility'))}</dt>
          <dd className="num">
            {volatility === null ? '—' : formatPercent(volatility, locale)}
          </dd>
        </div>
      </dl>

      <ul className="planner-allocation-list">
        {ASSET_GROUPS.filter((group) => (template.allocation[group] ?? 0) > 0).map(
          (group) => (
            <li key={group}>
              <span>{groupLabel(t, group)}</span>
              <b className="num">{formatPercent(template.allocation[group] ?? 0, locale)}</b>
            </li>
          ),
        )}
      </ul>

      <div className="planner-template-risks">
        <strong>{t('Possible risks')}</strong>
        <ul>
          {template.riskKeys.map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ul>
      </div>

      <p className="muted small">
        {t(
          'Illustrative Vietnam-market starting point. All weights and assumptions remain editable and are not investment advice.',
        )}
      </p>
    </div>
  )
}
