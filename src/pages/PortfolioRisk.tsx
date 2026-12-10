import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Card, Field, PageHeader, Button } from '../components/ui'
import { db } from '../db/db'
import { formatMoney, formatPercent } from '../domain/money'
import { calculatePortfolioRisk, stressTestPortfolio } from '../domain/portfolioRisk'
import { useI18n } from '../i18n'

function ExposureTable({
  title,
  label,
  entries,
}: {
  title: string
  label: string
  entries: ReturnType<typeof calculatePortfolioRisk>['tickers']
}) {
  const { t, locale } = useI18n()
  return (
    <Card
      title={t(title)}
      subtitle={t('Rows at 40% or more of stock value are highlighted.')}
      className="portfolio-exposure-card"
      padded={false}
    >
      {entries.length === 0 ? (
        <p className="muted empty-state">{t('No stock exposure to show.')}</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t(label)}</th>
                <th className="right">{t('Stock value')}</th>
                <th className="right">{t('Share of stocks')}</th>
                <th className="right">{t('Share of net worth')}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.key}>
                  <td>
                    <strong>{entry.label === 'Unclassified' ? t(entry.label) : entry.label}</strong>
                    {entry.shareOfStocks >= 0.4 ? (
                      <span className="badge badge-gold concentration-badge">
                        {t('High concentration')}
                      </span>
                    ) : null}
                  </td>
                  <td className="right num">{formatMoney(entry.value, locale)}</td>
                  <td className="right num">{formatPercent(entry.shareOfStocks, locale)}</td>
                  <td className="right num">
                    {entry.shareOfNetWorth === null
                      ? '—'
                      : formatPercent(entry.shareOfNetWorth, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

export function PortfolioRiskPage() {
  const { t, locale } = useI18n()
  const assets = useLiveQuery(() => db.assets.toArray(), [], [])
  const liabilities = useLiveQuery(() => db.liabilities.toArray(), [], [])
  const [priceChangePercent, setPriceChangePercent] = useState(-20)
  const summary = useMemo(
    () => calculatePortfolioRisk(assets, liabilities),
    [assets, liabilities],
  )
  const stress = stressTestPortfolio(summary, priceChangePercent)
  const formattedPriceChange = formatPercent(priceChangePercent / 100, locale, 0)
  const displayedPriceChange =
    priceChangePercent > 0 ? `+${formattedPriceChange}` : formattedPriceChange

  return (
    <>
      <PageHeader
        title={t('Portfolio concentration and stress test')}
        subtitle={t('Review stock exposure by ticker and sector, then model a price move.')}
      />

      <div className="portfolio-risk-summary">
        <Card title={t('Stock value')}>
          <strong className="tool-metric-value num">{formatMoney(summary.stockValue, locale)}</strong>
        </Card>
        <Card title={t('Stock share of net worth')}>
          <strong className="tool-metric-value num">
            {summary.stockShareOfNetWorth === null
              ? '—'
              : formatPercent(summary.stockShareOfNetWorth, locale)}
          </strong>
        </Card>
        <Card title={t('Scenario impact')}>
          <strong
            className={`tool-metric-value num ${
              stress.impact < 0 ? 'gain-down' : 'gain-up'
            }`}
          >
            {formatMoney(stress.impact, locale, { signed: true })}
          </strong>
        </Card>
        <Card title={t('Net worth after scenario')}>
          <strong className="tool-metric-value num">
            {formatMoney(stress.projectedNetWorth, locale)}
          </strong>
        </Card>
      </div>

      <Card
        title={t('Stock price stress test')}
        subtitle={t('Only stock values change; other assets and liabilities stay the same.')}
      >
        <div className="portfolio-scenario-controls">
          <Field
            label={
              <span className="tool-range-label">
                {t('Stock price change')}
                <b>{displayedPriceChange}</b>
              </span>
            }
            htmlFor="portfolio-price-change"
            hint={t('Stock value is floored at zero for price drops below -100%.')}
            className="portfolio-scenario-slider"
          >
            <input
              id="portfolio-price-change"
              className="tool-range"
              type="range"
              min="-300"
              max="300"
              step="1"
              value={priceChangePercent}
              aria-valuetext={displayedPriceChange}
              onChange={(event) => setPriceChangePercent(Number(event.target.value))}
            />
            <div className="portfolio-slider-scale" aria-hidden="true">
              <span>-300%</span>
              <span>0%</span>
              <span>+300%</span>
            </div>
          </Field>
          <div className="portfolio-presets" aria-label={t('Common stress scenarios')}>
            {[-10, -20, -30].map((value) => (
              <Button
                key={value}
                size="sm"
                variant={priceChangePercent === value ? 'soft' : 'ghost'}
                aria-pressed={priceChangePercent === value}
                onClick={() => setPriceChangePercent(value)}
              >
                {value}%
              </Button>
            ))}
          </div>
        </div>
      </Card>

      <p className="muted small portfolio-assumption">
        {t(
          'This is a scenario calculation, not a forecast or investment recommendation. It uses current asset values and does not model correlations or liquidity.',
        )}
      </p>

      <div className="portfolio-exposure-grid">
        <ExposureTable title="Exposure by ticker" label="Ticker" entries={summary.tickers} />
        <ExposureTable title="Exposure by sector" label="Sector" entries={summary.sectors} />
      </div>
    </>
  )
}
