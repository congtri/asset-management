import type { ProjectionPoint } from '../../domain/planner'
import { formatMoney } from '../../domain/money'
import { useI18n } from '../../i18n'

const WIDTH = 720
const HEIGHT = 280
const PADDING = { top: 18, right: 18, bottom: 34, left: 78 }

export function PlannerChart({
  points,
  target,
  years,
}: {
  points: ProjectionPoint[]
  target: number
  years: number
}) {
  const { t, locale } = useI18n()
  const values = points.map((point) => point.value)
  if (values.length === 0) {
    return <p className="tool-note">{t('Not enough data to calculate.')}</p>
  }

  const maxValue = Math.max(target, ...values, 1) * 1.05
  const plotWidth = WIDTH - PADDING.left - PADDING.right
  const plotHeight = HEIGHT - PADDING.top - PADDING.bottom
  const x = (year: number) => PADDING.left + (year / Math.max(1, years)) * plotWidth
  const y = (value: number) => PADDING.top + plotHeight - (value / maxValue) * plotHeight

  const tickCount = 4
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) => {
    const value = (maxValue * index) / tickCount
    return { value, y: y(value) }
  })
  const yearStep = years <= 10 ? 1 : Math.ceil(years / 5)
  const yearTicks = Array.from(
    { length: Math.floor(years / yearStep) + 1 },
    (_, index) => index * yearStep,
  )
  if (yearTicks[yearTicks.length - 1] !== years) yearTicks.push(years)

  return (
    <div className="planner-chart">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={t('Projected net worth')}
      >
        <title>{t('Projected net worth')}</title>
        {ticks.map((tick) => (
          <g key={tick.value}>
            <line
              className="planner-chart-grid"
              x1={PADDING.left}
              x2={WIDTH - PADDING.right}
              y1={tick.y}
              y2={tick.y}
            />
            <text className="planner-chart-axis" x={PADDING.left - 8} y={tick.y + 4} textAnchor="end">
              {formatMoney(tick.value, locale, { compact: true })}
            </text>
          </g>
        ))}

        {yearTicks.map((year) => (
          <text
            key={year}
            className="planner-chart-axis"
            x={x(year)}
            y={HEIGHT - PADDING.bottom + 20}
            textAnchor="middle"
          >
            {year}
          </text>
        ))}

        <line
          className="planner-chart-target"
          x1={PADDING.left}
          x2={WIDTH - PADDING.right}
          y1={y(target)}
          y2={y(target)}
        />
        <text
          className="planner-chart-target-label"
          x={WIDTH - PADDING.right}
          y={Math.max(PADDING.top + 10, y(target) - 6)}
          textAnchor="end"
        >
          {t('Target')}
        </text>

        <polyline
          className="planner-chart-series is-expected"
          points={points
            .map((point) => `${x(point.year).toFixed(1)},${y(point.value).toFixed(1)}`)
            .join(' ')}
        />
      </svg>

      <ul className="planner-chart-legend">
        <li className="is-selected">
          <span className="planner-chart-key is-expected" aria-hidden="true" />
          {t('Expected projection')}
        </li>
        <li>
          <span className="planner-chart-key is-target" aria-hidden="true" />
          {t('Target')}
        </li>
      </ul>
    </div>
  )
}
