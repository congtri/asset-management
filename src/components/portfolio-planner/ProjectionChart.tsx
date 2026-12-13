import { Fragment, useState } from 'react'
import { formatMoney } from '../../domain/money'
import type { MarketScenario, PortfolioProjectionPoint } from '../../domain/types'
import { useI18n } from '../../i18n'
import { marketLabel } from './helpers'

const SERIES: Array<{ market: MarketScenario; className: string }> = [
  { market: 'bull', className: 'is-bull' },
  { market: 'base', className: 'is-base' },
  { market: 'bear', className: 'is-bear' },
]

export interface ProjectionSeries {
  market: MarketScenario
  points: PortfolioProjectionPoint[]
}

export function ProjectionChart({
  series,
  targetNav,
}: {
  series: ProjectionSeries[]
  targetNav: number | null
}) {
  const { t, locale } = useI18n()
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const drawable = series.filter((entry) => entry.points.length > 0)
  if (drawable.length === 0) {
    return <p className="muted small planner-chart-empty">{t('Projection needs a complete allocation and market returns.')}</p>
  }

  const length = Math.max(...drawable.map((entry) => entry.points.length))
  const width = 640
  const height = 250
  const padLeft = 56
  const padRight = 16
  const padTop = 18
  const padBottom = 34
  const innerW = width - padLeft - padRight
  const innerH = height - padTop - padBottom
  const values = drawable.flatMap((entry) => entry.points.map((point) => point.totalNav))
  const maxValue = Math.max(
    ...values,
    ...(targetNav !== null ? [targetNav] : []),
    1,
  )
  const minValue = Math.min(0, ...values, ...(targetNav !== null ? [targetNav] : []))
  const range = maxValue - minValue || 1
  const x = (index: number) =>
    padLeft + (length <= 1 ? innerW / 2 : (innerW / (length - 1)) * index)
  const y = (value: number) => padTop + innerH - ((value - minValue) / range) * innerH
  const activePointIndex = activeIndex === null ? null : Math.min(activeIndex, length - 1)

  return (
    <div className="planner-chart" onMouseLeave={() => setActiveIndex(null)}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={t('Projected net worth for Bull, Base and Bear paths')}
        preserveAspectRatio="none"
      >
        {[0, 0.5, 1].map((fraction) => {
          const value = minValue + range * fraction
          const lineY = y(value)
          return (
            <Fragment key={fraction}>
              <line x1={padLeft} x2={width - padRight} y1={lineY} y2={lineY} className="chart-grid" />
              <text x={padLeft - 8} y={lineY + 3} textAnchor="end" className="chart-label chart-y-label">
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
        {SERIES.map(({ market, className }) => {
          const entry = drawable.find((item) => item.market === market)
          if (!entry) return null
          const path = entry.points
            .map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(index)} ${y(point.totalNav)}`)
            .join(' ')
          return <path key={market} d={path} className={`planner-series ${className}`} fill="none" />
        })}
        {activePointIndex !== null && (
          <line
            x1={x(activePointIndex)}
            x2={x(activePointIndex)}
            y1={padTop}
            y2={padTop + innerH}
            className="planner-cursor"
          />
        )}
        {SERIES.map(({ market, className }) => {
          const entry = drawable.find((item) => item.market === market)
          if (!entry || activePointIndex === null) return null
          const point = entry.points[Math.min(activePointIndex, entry.points.length - 1)]
          if (!point) return null
          return (
            <circle
              key={market}
              cx={x(activePointIndex)}
              cy={y(point.totalNav)}
              r={4}
              className={`planner-dot ${className}`}
            />
          )
        })}
        {Array.from({ length }, (_, index) => {
          const labelInterval = Math.max(1, Math.ceil(length / 6))
          if (index !== 0 && index !== length - 1 && index % labelInterval !== 0) return null
          const sample = drawable[0].points[index]
          if (!sample) return null
          return (
            <text
              key={sample.period}
              x={x(index)}
              y={height - 10}
              textAnchor={index === 0 ? 'start' : index === length - 1 ? 'end' : 'middle'}
              className="chart-label chart-x-label"
            >
              {sample.period}
            </text>
          )
        })}
        <rect
          x={padLeft}
          y={padTop}
          width={innerW}
          height={innerH}
          fill="transparent"
          onMouseMove={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            const ratio = (event.clientX - bounds.left) / Math.max(1, bounds.width)
            setActiveIndex(Math.round(ratio * Math.max(1, length - 1)))
          }}
        />
      </svg>

      <div className="planner-chart-legend">
        {SERIES.map(({ market, className }) => {
          const entry = drawable.find((item) => item.market === market)
          const finalPoint = entry?.points.at(-1)
          return (
            <span key={market} className="planner-chart-legend-item">
              <span className={`planner-series-key ${className}`} aria-hidden="true" />
              <span>{marketLabel(t, market)}</span>
              <b className="num">
                {finalPoint ? formatMoney(finalPoint.totalNav, locale, { compact: true }) : '—'}
              </b>
            </span>
          )
        })}
        {targetNav !== null && (
          <span className="planner-chart-legend-item">
            <span className="planner-series-key is-target" aria-hidden="true" />
            <span>{t('Target NAV')}</span>
            <b className="num">{formatMoney(targetNav, locale, { compact: true })}</b>
          </span>
        )}
      </div>

      {activePointIndex !== null && (
        <div className="planner-chart-tooltip" role="status">
          <strong>{drawable[0].points[activePointIndex]?.period ?? ''}</strong>
          <dl>
            {SERIES.map(({ market }) => {
              const entry = drawable.find((item) => item.market === market)
              const point = entry?.points[activePointIndex]
              return (
                <Fragment key={market}>
                  <dt>{marketLabel(t, market)}</dt>
                  <dd>{point ? formatMoney(point.totalNav, locale) : '—'}</dd>
                </Fragment>
              )
            })}
          </dl>
        </div>
      )}
    </div>
  )
}
