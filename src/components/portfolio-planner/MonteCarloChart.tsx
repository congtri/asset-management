import { Fragment } from 'react'
import { formatMoney } from '../../domain/money'
import type { MonteCarloPoint } from '../../domain/portfolioMonteCarlo'
import { useI18n } from '../../i18n'

export function MonteCarloChart({
  points,
  targetNav,
}: {
  points: MonteCarloPoint[]
  targetNav: number | null
}) {
  const { t, locale } = useI18n()
  if (points.length === 0) {
    return (
      <p className="muted small planner-chart-empty">
        {t('Run the simulation to see a fan chart.')}
      </p>
    )
  }

  const width = 640
  const height = 250
  const padLeft = 56
  const padRight = 16
  const padTop = 18
  const padBottom = 34
  const innerW = width - padLeft - padRight
  const innerH = height - padTop - padBottom
  const values = points.flatMap((point) => [point.p5, point.p50, point.p95])
  const maxValue = Math.max(...values, targetNav ?? 0, 1)
  const minValue = Math.min(0, ...values)
  const range = maxValue - minValue || 1
  const x = (index: number) =>
    padLeft + (points.length <= 1 ? innerW / 2 : (innerW / (points.length - 1)) * index)
  const y = (value: number) => padTop + innerH - ((value - minValue) / range) * innerH
  const path = (key: 'p5' | 'p50' | 'p95') =>
    points
      .map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(index)} ${y(point[key])}`)
      .join(' ')

  return (
    <div className="planner-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={t('Monte Carlo percentile fan chart')}
        preserveAspectRatio="none"
      >
        {[0, 0.5, 1].map((fraction) => {
          const value = minValue + range * fraction
          return (
            <Fragment key={fraction}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y(value)}
                y2={y(value)}
                className="chart-grid"
              />
              <text
                x={padLeft - 8}
                y={y(value) + 3}
                textAnchor="end"
                className="chart-label chart-y-label"
              >
                {formatMoney(value, locale, { compact: true, currency: false })}
              </text>
            </Fragment>
          )
        })}
        {targetNav !== null && (
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={y(targetNav)}
            y2={y(targetNav)}
            className="planner-target-line"
          />
        )}
        <path d={path('p95')} className="planner-series is-bull" fill="none" />
        <path d={path('p50')} className="planner-series is-base" fill="none" />
        <path d={path('p5')} className="planner-series is-bear" fill="none" />
        {points.map((point, index) => {
          const labelInterval = Math.max(1, Math.ceil(points.length / 6))
          if (index !== 0 && index !== points.length - 1 && index % labelInterval !== 0) {
            return null
          }
          return (
            <text
              key={point.period}
              x={x(index)}
              y={height - 10}
              textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'}
              className="chart-label chart-x-label"
            >
              {point.period}
            </text>
          )
        })}
      </svg>
      <div className="planner-chart-legend">
        <span className="planner-chart-legend-item">
          <span className="planner-series-key is-bull" aria-hidden="true" />
          <span>{t('95th percentile')}</span>
        </span>
        <span className="planner-chart-legend-item">
          <span className="planner-series-key is-base" aria-hidden="true" />
          <span>{t('Median')}</span>
        </span>
        <span className="planner-chart-legend-item">
          <span className="planner-series-key is-bear" aria-hidden="true" />
          <span>{t('5th percentile')}</span>
        </span>
        {targetNav !== null && (
          <span className="planner-chart-legend-item">
            <span className="planner-series-key is-target" aria-hidden="true" />
            <span>{t('Target NAV')}</span>
          </span>
        )}
      </div>
    </div>
  )
}
