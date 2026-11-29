import { Fragment, useId, useState } from 'react'
import { formatMoney, formatPercent } from '../domain/money'
import { snapshotAssetsTotal, snapshotTotal, sortSnapshots } from '../domain/netWorth'
import type { AllocationSlice } from '../domain/netWorth'
import { snapshotLabel } from '../domain/periods'
import { ASSET_GROUPS, GROUP_META, type Snapshot } from '../domain/types'
import { useI18n } from '../i18n'

export function AllocationDonut({
  slices,
  total,
  size = 200,
  thickness = 26,
}: {
  slices: AllocationSlice[]
  total: number
  size?: number
  thickness?: number
}) {
  const { locale, t } = useI18n()
  const visible = slices.filter((slice) => slice.share > 0.0001)
  const radius = (size - thickness) / 2
  const center = size / 2
  const circumference = 2 * Math.PI * radius
  const gap = visible.length > 1 ? Math.min(circumference * 0.008, 8) : 0
  let cursor = 0

  return (
    <div className="alloc-donut" style={{ width: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={t('Asset distribution')}>
        <circle
          className="donut-track"
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          strokeWidth={thickness}
        />
        {visible.map((slice) => {
          const length = slice.share * circumference
          const dash = Math.max(length - gap, Math.min(length, 0.5))
          const offset = cursor
          cursor += length
          return (
            <circle
              key={slice.group}
              className="donut-seg"
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={GROUP_META[slice.group].color}
              strokeWidth={thickness}
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-offset}
              transform={`rotate(-90 ${center} ${center})`}
            >
              <title>
                {t(GROUP_META[slice.group].label)} · {formatMoney(slice.value, locale)} ·{' '}
                {(slice.share * 100).toFixed(1)}%
              </title>
            </circle>
          )
        })}
      </svg>
      <div className="donut-center" aria-hidden="true">
        <span>{t('Total assets')}</span>
        <strong className="num">{formatMoney(total, locale, { compact: true })}</strong>
      </div>
    </div>
  )
}

export function AllocationChart({
  slices,
  total,
  showZero = false,
}: {
  slices: AllocationSlice[]
  total: number
  showZero?: boolean
}) {
  return (
    <div className="alloc-chart">
      <AllocationDonut slices={slices} total={total} />
      <AllocationLegend slices={slices} total={total} showZero={showZero} />
    </div>
  )
}

export function AllocationLegend({
  slices,
  total,
  showZero = false,
}: {
  slices: AllocationSlice[]
  total: number
  showZero?: boolean
}) {
  const { locale, t } = useI18n()
  const rows = showZero ? slices : slices.filter((slice) => slice.value !== 0)
  return (
    <ul className="alloc-legend">
      {rows.map((slice) => (
        <li key={slice.group}>
          <span
            className="legend-dot"
            style={{ background: GROUP_META[slice.group].color }}
            aria-hidden="true"
          />
          <span className="legend-label">{t(GROUP_META[slice.group].label)}</span>
          <span className="legend-value num">{formatMoney(slice.value, locale)}</span>
          <span className="legend-share num">
            {total > 0 ? `${(slice.share * 100).toFixed(1)}%` : '—'}
          </span>
        </li>
      ))}
    </ul>
  )
}

export function TrendChart({ snapshots }: { snapshots: Snapshot[] }) {
  const { locale, t } = useI18n()
  const gradientId = useId().replace(/[^a-zA-Z0-9]/g, '')
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const sorted = sortSnapshots(snapshots)
  if (sorted.length === 0) return null

  const width = 640
  const height = 240
  const padX = 58
  const padTop = 26
  const padBottom = 36
  const innerW = width - padX * 2
  const innerH = height - padTop - padBottom
  const values = sorted.map(snapshotTotal)
  let min = Math.min(...values)
  let max = Math.max(...values)
  if (min === max) {
    const bump = Math.max(Math.abs(max) * 0.02, 1)
    min -= bump
    max += bump
  } else {
    const pad = (max - min) * 0.08
    min -= pad
    max += pad
  }
  const range = max - min

  const xAt = (index: number) =>
    sorted.length === 1 ? padX + innerW / 2 : padX + (index / (sorted.length - 1)) * innerW
  const yAt = (value: number) => padTop + innerH - ((value - min) / range) * innerH

  const points = sorted.map((snapshot, index) => ({
    x: xAt(index),
    y: yAt(snapshotTotal(snapshot)),
    snapshot,
    previous: index > 0 ? sorted[index - 1] : null,
  }))
  const line = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(' ')
  const last = points[points.length - 1]
  const first = points[0]
  const area =
    points.length > 1
      ? `${line} L${last.x.toFixed(1)} ${(padTop + innerH).toFixed(1)} L${first.x.toFixed(
          1,
        )} ${(padTop + innerH).toFixed(1)} Z`
      : ''

  const changeLabel = (point: (typeof points)[number]) => {
    if (!point.previous) return t('First recorded period')
    const change = snapshotTotal(point.snapshot) - snapshotTotal(point.previous)
    const previousTotal = snapshotTotal(point.previous)
    const percent =
      previousTotal !== 0
        ? ` (${formatPercent(change / Math.abs(previousTotal), locale)})`
        : ''
    return `${formatMoney(change, locale, { signed: true })}${percent}`
  }

  const activeIndex = hoveredIndex ?? selectedIndex
  const activePoint = activeIndex === null ? null : (points[activeIndex] ?? null)

  return (
    <div className="trend-chart" onMouseLeave={() => setHoveredIndex(null)}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={t('Net worth trend')}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((fraction) => {
          const y = padTop + innerH * fraction
          return (
            <line
              key={fraction}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              className="chart-grid"
            />
          )
        })}
        <line
          x1={padX}
          x2={width - padX}
          y1={padTop + innerH}
          y2={padTop + innerH}
          className="chart-axis chart-axis-x"
        />
        <line
          x1={padX}
          x2={padX}
          y1={padTop}
          y2={padTop + innerH}
          className="chart-axis chart-axis-y"
        />
        <text
          x={padX - 8}
          y={padTop - 8}
          textAnchor="end"
          className="chart-label chart-y-label"
        >
          {formatMoney(max, locale, { compact: true, currency: false })}
        </text>
        <text
          x={padX - 8}
          y={padTop + innerH + 8}
          textAnchor="end"
          className="chart-label chart-y-label"
        >
          {formatMoney(min, locale, { compact: true, currency: false })}
        </text>
        {area && <path d={area} fill={`url(#${gradientId})`} />}
        {points.length > 1 && <path d={line} className="chart-line" />}
        {points.map((point, index) => (
          <circle
            key={`${point.snapshot.id}-hit-area`}
            cx={point.x}
            cy={point.y}
            r={10}
            className="chart-hit-area"
            tabIndex={0}
            role="button"
            aria-pressed={selectedIndex === index}
            aria-label={`${snapshotLabel(point.snapshot.period, locale)}. ${t('Net worth')}: ${formatMoney(snapshotTotal(point.snapshot), locale)}. ${t('Change')}: ${changeLabel(point)}`}
            onMouseEnter={() => setHoveredIndex(index)}
            onFocus={() => setHoveredIndex(index)}
            onBlur={() =>
              setHoveredIndex((current) => (current === index ? null : current))
            }
            onClick={() =>
              setSelectedIndex((current) => (current === index ? null : index))
            }
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                setSelectedIndex((current) => (current === index ? null : index))
              }
            }}
          />
        ))}
        {points.map((point, index) => (
          <circle
            key={point.snapshot.id}
            cx={point.x}
            cy={point.y}
            r={index === points.length - 1 ? 5 : 3.2}
            pointerEvents="none"
            className={`chart-dot ${
              index === points.length - 1 ? 'chart-dot-last' : ''
            } ${index === activeIndex ? 'chart-dot-hovered' : ''}`.trim()}
          />
        ))}
        {points.map((point, index) => {
          return (
            <text
              key={point.snapshot.id}
              x={point.x}
              y={height - 10}
              textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'}
              className="chart-label chart-x-label"
            >
              {snapshotLabel(point.snapshot.period, locale)}
            </text>
          )
        })}
      </svg>
      <div className={`trend-tooltip ${activePoint ? '' : 'is-empty'}`.trim()} role="status">
        {activePoint ? (
          <>
            <strong className="trend-tooltip-title">
              {snapshotLabel(activePoint.snapshot.period, locale)}
            </strong>
            <dl className="trend-tooltip-list">
              <dt>{t('Total assets')}</dt>
              <dd>{formatMoney(snapshotAssetsTotal(activePoint.snapshot), locale)}</dd>
              <dt>{t('Total liabilities')}</dt>
              <dd>{formatMoney(activePoint.snapshot.liabilities ?? 0, locale)}</dd>
              <dt className="is-strong">{t('Net worth')}</dt>
              <dd className="is-strong">{formatMoney(snapshotTotal(activePoint.snapshot), locale)}</dd>
              {ASSET_GROUPS.map((group) => (
                <Fragment key={group}>
                  <dt>{t(GROUP_META[group].label)}</dt>
                  <dd>{formatMoney(activePoint.snapshot.groups[group] ?? 0, locale)}</dd>
                </Fragment>
              ))}
              <dt className="is-strong">{t('Change')}</dt>
              <dd className="is-strong">{changeLabel(activePoint)}</dd>
            </dl>
          </>
        ) : (
          <p>{t('Hover over or select a point to see its summary.')}</p>
        )}
      </div>
    </div>
  )
}
