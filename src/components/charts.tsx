import { useId } from 'react'
import { formatMoney } from '../domain/money'
import { snapshotTotal, sortSnapshots } from '../domain/netWorth'
import type { AllocationSlice } from '../domain/netWorth'
import { snapshotLabel } from '../domain/periods'
import { GROUP_META, type Snapshot } from '../domain/types'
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
  const sorted = sortSnapshots(snapshots)
  if (sorted.length === 0) return null

  const width = 640
  const height = 240
  const padX = 16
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

  const labelIndexes =
    sorted.length <= 3
      ? sorted.map((_, index) => index)
      : [0, Math.floor((sorted.length - 1) / 2), sorted.length - 1]

  return (
    <div className="trend-chart">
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
        <text x={width - padX} y={padTop - 8} textAnchor="end" className="chart-label">
          {formatMoney(max, locale, { compact: true, currency: false })}
        </text>
        <text
          x={width - padX}
          y={padTop + innerH + 14}
          textAnchor="end"
          className="chart-label"
        >
          {formatMoney(min, locale, { compact: true, currency: false })}
        </text>
        {area && <path d={area} fill={`url(#${gradientId})`} />}
        {points.length > 1 && <path d={line} className="chart-line" />}
        {points.map((point, index) => (
          <circle
            key={point.snapshot.id}
            cx={point.x}
            cy={point.y}
            r={index === points.length - 1 ? 5 : 3.2}
            className={index === points.length - 1 ? 'chart-dot chart-dot-last' : 'chart-dot'}
          >
            <title>
              {snapshotLabel(point.snapshot.period, locale)} · {formatMoney(snapshotTotal(point.snapshot), locale)}
            </title>
          </circle>
        ))}
        {labelIndexes.map((index) => {
          const point = points[index]
          if (!point) return null
          return (
            <text
              key={point.snapshot.id}
              x={point.x}
              y={height - 10}
              textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'}
              className="chart-label"
            >
              {snapshotLabel(point.snapshot.period, locale)}
            </text>
          )
        })}
      </svg>
    </div>
  )
}
