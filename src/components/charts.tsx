import { Fragment, useState } from 'react'
import { formatMoney, formatPercent } from '../domain/money'
import { snapshotAssetsTotal, snapshotTotal, sortSnapshots } from '../domain/netWorth'
import type { AllocationSlice } from '../domain/netWorth'
import { snapshotEndDate, snapshotLabel } from '../domain/periods'
import { ASSET_GROUPS, GROUP_META, type AssetGroup, type Snapshot } from '../domain/types'
import { useI18n } from '../i18n'
import { Field } from './ui'

export function AllocationDonut({
  slices,
  total,
  hideValues = false,
  size = 200,
  thickness = 26,
}: {
  slices: AllocationSlice[]
  total: number
  hideValues?: boolean
  size?: number
  thickness?: number
}) {
  const { locale, t } = useI18n()
  const visible = slices.filter((slice) => slice.share > 0.0001)
  const radius = (size - thickness) / 2
  const center = size / 2
  const circumference = 2 * Math.PI * radius
  const gap = visible.length > 1 ? Math.min(circumference * 0.008, 8) : 0
  const [hoveredGroup, setHoveredGroup] = useState<AssetGroup | null>(null)
  let cursor = 0
  const segments = visible.map((slice) => {
    const length = slice.share * circumference
    const dash = Math.max(length - gap, Math.min(length, 0.5))
    const segment = { slice, dash, offset: cursor }
    cursor += length
    return segment
  })
  const activeSegment = segments.find((segment) => segment.slice.group === hoveredGroup)
  const activeAngle = activeSegment
    ? ((activeSegment.offset + activeSegment.dash / 2) / circumference) * 2 * Math.PI -
      Math.PI / 2
    : 0
  const tooltipX = center + radius * Math.cos(activeAngle)
  const tooltipY = center + radius * Math.sin(activeAngle)

  return (
    <div
      className="alloc-donut"
      style={{ width: size }}
      onMouseLeave={() => setHoveredGroup(null)}
    >
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={t('Asset distribution')}>
        <circle
          className="donut-track"
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          strokeWidth={thickness}
        />
        {segments.map(({ slice, dash, offset }) => {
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
              tabIndex={0}
              role="img"
              aria-label={
                hideValues
                  ? t(GROUP_META[slice.group].label)
                  : `${t(GROUP_META[slice.group].label)}: ${formatMoney(slice.value, locale)}, ${(slice.share * 100).toFixed(1)}%`
              }
              onMouseEnter={() => setHoveredGroup(slice.group)}
              onMouseLeave={() =>
                setHoveredGroup((current) => (current === slice.group ? null : current))
              }
              onFocus={() => setHoveredGroup(slice.group)}
              onBlur={() =>
                setHoveredGroup((current) => (current === slice.group ? null : current))
              }
            />
          )
        })}
      </svg>
      <div className="donut-center" aria-hidden="true">
        <span>{t('Total assets')}</span>
        <strong className="num">
          {hideValues ? '***' : formatMoney(total, locale, { compact: true })}
        </strong>
      </div>
      {activeSegment && (
        <div
          className="alloc-segment-tooltip"
          role="tooltip"
          style={{
            left: `${(tooltipX / size) * 100}%`,
            top: `${(tooltipY / size) * 100}%`,
            transform:
              tooltipX > center
                ? 'translate(calc(-100% - 9px), -50%)'
                : 'translate(9px, -50%)',
          }}
        >
          <strong>{t(GROUP_META[activeSegment.slice.group].label)}</strong>
          <span className="alloc-segment-tooltip-value">
            {hideValues ? '***' : formatMoney(activeSegment.slice.value, locale)}
          </span>
          <span className="alloc-segment-tooltip-share">
            {formatPercent(activeSegment.slice.share, locale)}
          </span>
        </div>
      )}
    </div>
  )
}

export function AllocationChart({
  slices,
  total,
  showZero = false,
  hideValues = false,
}: {
  slices: AllocationSlice[]
  total: number
  showZero?: boolean
  hideValues?: boolean
}) {
  return (
    <div className="alloc-chart">
      <AllocationDonut slices={slices} total={total} hideValues={hideValues} />
      <AllocationLegend
        slices={slices}
        total={total}
        showZero={showZero}
        hideValues={hideValues}
      />
    </div>
  )
}

export function AllocationLegend({
  slices,
  total,
  showZero = false,
  hideValues = false,
}: {
  slices: AllocationSlice[]
  total: number
  showZero?: boolean
  hideValues?: boolean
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
          <span className="legend-value num">
            {hideValues ? '***' : formatMoney(slice.value, locale)}
          </span>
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
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const [hoveredSegment, setHoveredSegment] = useState<{
    index: number
    group: AssetGroup
  } | null>(null)
  const [selectedGroup, setSelectedGroup] = useState<AssetGroup | null>(null)
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const allSnapshots = sortSnapshots(snapshots)
  if (allSnapshots.length === 0) return null

  const firstDate = snapshotEndDate(allSnapshots[0].period)
  const lastDate = snapshotEndDate(allSnapshots[allSnapshots.length - 1].period)
  const rangeStart = fromDate || firstDate
  const rangeEnd = toDate || lastDate
  const sorted = allSnapshots.filter((snapshot) => {
    const date = snapshotEndDate(snapshot.period)
    return date >= rangeStart && date <= rangeEnd
  })

  const clearSelection = () => {
    setHoveredIndex(null)
    setSelectedIndex(null)
    setHoveredSegment(null)
    setSelectedGroup(null)
  }
  const dateRangeControls = (
    <div className="trend-chart-range">
      <Field label={t('From date')} htmlFor="trend-from-date">
        <input
          id="trend-from-date"
          className="input"
          type="date"
          min={firstDate}
          max={rangeEnd}
          value={rangeStart}
          onChange={(event) => {
            setFromDate(event.target.value)
            clearSelection()
          }}
        />
      </Field>
      <Field label={t('To date')} htmlFor="trend-to-date">
        <input
          id="trend-to-date"
          className="input"
          type="date"
          min={rangeStart}
          max={lastDate}
          value={rangeEnd}
          onChange={(event) => {
            setToDate(event.target.value)
            clearSelection()
          }}
        />
      </Field>
    </div>
  )

  if (sorted.length === 0) {
    return (
      <>
        {dateRangeControls}
        <p className="trend-chart-empty">{t('No snapshots found in this date range.')}</p>
      </>
    )
  }

  const width = 640
  const height = 240
  const padX = 52
  const padTop = 22
  const padBottom = 38
  const innerW = width - padX * 2
  const innerH = height - padTop - padBottom
  const points = sorted.map((snapshot, index) => ({
    x: padX + (innerW / sorted.length) * (index + 0.5),
    snapshot,
    previous: index > 0 ? sorted[index - 1] : null,
  }))
  const totals = points.map((point) =>
    ASSET_GROUPS.reduce(
      (sum, group) => sum + Math.max(0, point.snapshot.groups[group] ?? 0),
      0,
    ),
  )
  const maxTotal = Math.max(...totals, 0)
  const scaleMax = maxTotal > 0 ? maxTotal : 1
  const slotWidth = innerW / points.length
  const barWidth = Math.min(34, slotWidth * 0.64)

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

  const periodTickLabel = (point: (typeof points)[number], index: number) => {
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(point.snapshot.period)
    if (!dateMatch) return snapshotLabel(point.snapshot.period, locale)
    const [, year, month, day] = dateMatch
    const previousYear = points[index - 1]?.snapshot.period.slice(0, 4)
    const date = new Date(Number(year), Number(month) - 1, Number(day), 12)
    return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-US', {
      month: 'short',
      ...(index === 0 || previousYear !== year ? { year: '2-digit' } : {}),
    }).format(date)
  }

  const activeIndex = hoveredIndex ?? selectedIndex
  const activePoint = activeIndex === null ? null : (points[activeIndex] ?? null)
  const activeTotal = activePoint ? snapshotAssetsTotal(activePoint.snapshot) : 0
  const activeSegment = hoveredSegment
  const activeSegmentPoint = activeSegment ? points[activeSegment.index] : null
  const activeSegmentValue =
    activeSegmentPoint && activeSegment
      ? Math.max(0, activeSegmentPoint.snapshot.groups[activeSegment.group] ?? 0)
      : 0
  const activeSegmentGroupIndex = activeSegment
    ? ASSET_GROUPS.indexOf(activeSegment.group)
    : -1
  const activeSegmentStackBefore =
    activeSegmentPoint && activeSegmentGroupIndex >= 0
      ? ASSET_GROUPS.slice(0, activeSegmentGroupIndex).reduce(
          (sum, group) =>
            sum + Math.max(0, activeSegmentPoint.snapshot.groups[group] ?? 0),
          0,
        )
      : 0
  const activeSegmentY =
    padTop +
    innerH -
    ((activeSegmentStackBefore + activeSegmentValue / 2) / scaleMax) * innerH

  return (
    <>
      {dateRangeControls}
      <div
        className="trend-chart"
        onMouseLeave={() => {
          setHoveredIndex(null)
          setHoveredSegment(null)
        }}
      >
        <div className="trend-chart-plot">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={t('Asset composition across snapshots')}
        preserveAspectRatio="none"
      >
        {[0, 0.5, 1].map((fraction) => {
          const y = padTop + innerH * (1 - fraction)
          return (
            <Fragment key={fraction}>
              <line
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                className="chart-grid"
              />
              <text
                x={padX - 8}
                y={y + 3}
                textAnchor="end"
                className="chart-label chart-y-label"
              >
                {formatMoney(scaleMax * fraction, locale, {
                  compact: true,
                  currency: false,
                })}
              </text>
            </Fragment>
          )
        })}
        <line
          x1={padX}
          x2={width - padX}
          y1={padTop + innerH}
          y2={padTop + innerH}
          className="chart-axis chart-axis-x"
        />
        {points.map((point, index) => {
          let stackedValue = 0
          return (
            <g key={point.snapshot.id} className="trend-chart-column">
              {ASSET_GROUPS.map((group) => {
                const value = Math.max(0, point.snapshot.groups[group] ?? 0)
                const segmentHeight = (value / scaleMax) * innerH
                const y = padTop + innerH - ((stackedValue + value) / scaleMax) * innerH
                stackedValue += value
                return (
                  <rect
                    key={group}
                    x={point.x - barWidth / 2}
                    y={y}
                    width={barWidth}
                    height={segmentHeight}
                    fill={GROUP_META[group].color}
                    className="trend-chart-segment"
                    tabIndex={segmentHeight > 0 ? 0 : -1}
                    role="button"
                    aria-pressed={
                      selectedIndex === index && selectedGroup === group
                    }
                    aria-label={`${snapshotLabel(point.snapshot.period, locale)}. ${t(GROUP_META[group].label)}: ${formatMoney(value, locale)}${totals[index] > 0 ? `, ${formatPercent(value / totals[index], locale)}` : ''}`}
                    onMouseEnter={() => {
                      setHoveredIndex(index)
                      setHoveredSegment({ index, group })
                    }}
                    onFocus={() => {
                      setHoveredIndex(index)
                      setHoveredSegment({ index, group })
                    }}
                    onBlur={() => {
                      setHoveredSegment((current) =>
                        current?.index === index && current.group === group
                          ? null
                          : current,
                      )
                      setHoveredIndex((current) => (current === index ? null : current))
                    }}
                    onMouseLeave={() => {
                      setHoveredSegment((current) =>
                        current?.index === index && current.group === group
                          ? null
                          : current,
                      )
                      setHoveredIndex((current) => (current === index ? null : current))
                    }}
                    onClick={() => {
                      const isSelected =
                        selectedIndex === index && selectedGroup === group
                      setSelectedIndex(isSelected ? null : index)
                      setSelectedGroup(isSelected ? null : group)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        const isSelected =
                          selectedIndex === index && selectedGroup === group
                        setSelectedIndex(isSelected ? null : index)
                        setSelectedGroup(isSelected ? null : group)
                      }
                    }}
                  >
                  </rect>
                )
              })}
            </g>
          )
        })}
        {points.map((point, index) => {
          const period = point.snapshot.period
          const isDate = /^\d{4}-\d{2}-\d{2}$/.test(period)
          const yearChanged =
            isDate && index > 0 && period.slice(0, 4) !== points[index - 1].snapshot.period.slice(0, 4)
          const labelInterval = Math.ceil(points.length / 8)
          const showLabel =
            points.length <= 8 ||
            index === 0 ||
            index === points.length - 1 ||
            index % labelInterval === 0 ||
            yearChanged
          return showLabel ? (
            <text
              key={point.snapshot.id}
              x={point.x}
              y={height - 10}
              textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'}
              className="chart-label chart-x-label"
            >
              {periodTickLabel(point, index)}
            </text>
          ) : null
        })}
      </svg>
      {activeSegment && activeSegmentPoint && (
        <div
          className="trend-chart-point-tooltip"
          role="tooltip"
          style={{
            left: `${(activeSegmentPoint.x / width) * 100}%`,
            top: `${(activeSegmentY / height) * 100}%`,
            transform:
              activeSegmentPoint.x > width / 2
                ? 'translate(calc(-100% - 9px), -50%)'
                : 'translate(9px, -50%)',
          }}
        >
          <strong>{snapshotLabel(activeSegmentPoint.snapshot.period, locale)}</strong>
          <span className="trend-chart-point-tooltip-row">
            <span
              className="legend-dot"
              style={{ background: GROUP_META[activeSegment.group].color }}
              aria-hidden="true"
            />
            <span>{t(GROUP_META[activeSegment.group].label)}</span>
            <b>{formatMoney(activeSegmentValue, locale)}</b>
          </span>
          <span className="trend-chart-point-tooltip-share">
            {activeTotal > 0
              ? formatPercent(activeSegmentValue / activeTotal, locale)
              : '—'}
          </span>
        </div>
      )}
      </div>
        <ul className="trend-chart-legend">
          {ASSET_GROUPS.map((group) => (
            <li key={group}>
              <span
                className="legend-dot"
                style={{ background: GROUP_META[group].color }}
                aria-hidden="true"
              />
              <span>{t(GROUP_META[group].label)}</span>
            </li>
          ))}
        </ul>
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
                    <dd>
                      {formatMoney(activePoint.snapshot.groups[group] ?? 0, locale)}
                      {activeTotal > 0 &&
                        ` · ${formatPercent(
                          (activePoint.snapshot.groups[group] ?? 0) / activeTotal,
                          locale,
                        )}`}
                    </dd>
                  </Fragment>
                ))}
                <dt className="is-strong">{t('Change')}</dt>
                <dd className="is-strong">{changeLabel(activePoint)}</dd>
              </dl>
            </>
          ) : (
            <p>{t('Hover over or select a colored segment to see its details.')}</p>
          )}
        </div>
      </div>
    </>
  )
}
