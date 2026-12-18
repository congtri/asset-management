import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { PageHeader, Button, Card, Field, Segmented } from '../components/ui'
import { useI18n } from '../i18n'
import { formatMoney, formatNumber, parseSignedNumberInput } from '../domain/money'
import {
  DEFAULT_INPUTS,
  breakEven,
  buildHeatmap,
  buildLockTables,
  buildModel,
  buildScenarioSet,
  buildSensitivity,
  evalSold,
  exitComparison,
  mvScan,
  niceTicks,
  pStar,
  suggestTrim,
  toConfig,
  type HeatMetric,
  type PreEarningsInputs,
  type PStarResult,
} from '../domain/preEarnings'
import type { Locale } from '../domain/types'
import { downloadBlob } from '../lib/download'
import { PreEarningsExtras } from '../components/PreEarningsExtras'

const STORAGE_KEY = 'asset-ledger.preEarnings.v1'
const SCENARIO_NAMES = ['Tốt', 'Trung tính', 'Xấu'] as const

function signedPercent(value: number, _locale: Locale, digits = 1): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'percent',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: 'exceptZero',
  }).format(value / 100)
}

function plainPercent(value: number, _locale: Locale, digits = 1): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'percent',
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  }).format(value / 100)
}

function toneOf(value: number): string {
  return value > 0 ? 'is-up' : value < 0 ? 'is-down' : ''
}

function loadInputs(): PreEarningsInputs {
  if (typeof window === 'undefined') return DEFAULT_INPUTS
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_INPUTS
    const parsed = JSON.parse(raw) as Partial<PreEarningsInputs> & {
      cashRatePct?: number
      cashDays?: number
    }
    delete parsed.cashRatePct
    delete parsed.cashDays
    const scenarios = Array.isArray(parsed.scenarios)
      ? DEFAULT_INPUTS.scenarios.map((fallback, index) => ({
          movePct: Number(parsed.scenarios?.[index]?.movePct ?? fallback.movePct),
          probability: Number(
            parsed.scenarios?.[index]?.probability ?? fallback.probability,
          ),
        }))
      : DEFAULT_INPUTS.scenarios
    return {
      ...DEFAULT_INPUTS,
      ...parsed,
      scenarios,
    }
  } catch {
    return DEFAULT_INPUTS
  }
}

function csvCell(value: unknown): string {
  if (value == null) return ''
  if (typeof value === 'number') return String(Math.round(value * 100) / 100)
  return `"${String(value).replace(/"/g, '""')}"`
}

function useNumberDraft(value: number, onChange: (value: number) => void) {
  const formatDraft = (number: number) =>
    formatNumber(Number.isFinite(number) ? number : 0, 'vi', 4)
  const [draft, setDraft] = useState(formatDraft(value))
  const [isEditing, setIsEditing] = useState(false)
  const lastValue = useRef(value)
  const pendingSync = useRef(false)

  useEffect(() => {
    if (value !== lastValue.current) {
      lastValue.current = value
      if (isEditing) {
        pendingSync.current = true
      } else {
        setDraft(formatDraft(value))
      }
    } else if (!isEditing && pendingSync.current) {
      pendingSync.current = false
      setDraft(formatDraft(value))
    } else if (!isEditing && draft !== '') {
      setDraft(formatDraft(value))
    }
  }, [value, isEditing, draft])

  return {
    value: draft,
    onChange: (next: string) => {
      const isAppending = draft !== '' && next.startsWith(draft) && next.length > draft.length
      const stripped = next.replace(/\./g, '')
      const directValue = parseSignedNumberInput(isAppending ? stripped : next)
      const numericValue =
        next.trim() === ''
          ? 0
          : directValue ?? parseSignedNumberInput(stripped)
      const draftValue =
        next === ''
          ? ''
          : next.endsWith('.') || next.endsWith(',')
            ? next
            : numericValue !== null && (isAppending || directValue === null)
              ? String(numericValue)
              : next
      setDraft(draftValue)
      if (numericValue !== null) {
        lastValue.current = numericValue
        onChange(numericValue)
      }
    },
    onFocus: () => setIsEditing(true),
    onBlur: () => {
      setIsEditing(false)
      if (draft !== '') setDraft(formatDraft(value))
    },
  }
}

function NumberField({
  id,
  label,
  hint,
  value,
  onChange,
  suffix,
  disabled,
}: {
  id: string
  label: ReactNode
  hint?: ReactNode
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  suffix?: string
  disabled?: boolean
}) {
  const numberInput = useNumberDraft(value, onChange)

  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <div className={`tool-number ${suffix ? 'has-suffix' : ''}`.trim()}>
        <input
          id={id}
          className="input num"
          type="text"
          inputMode="decimal"
          value={numberInput.value}
          disabled={disabled}
          onChange={(event) => numberInput.onChange(event.target.value)}
          onFocus={numberInput.onFocus}
          onBlur={numberInput.onBlur}
        />
        {suffix ? <span className="tool-suffix">{suffix}</span> : null}
      </div>
    </Field>
  )
}

function InlineNumber({
  value,
  onChange,
  suffix,
  ariaLabel,
}: {
  value: number
  onChange: (value: number) => void
  suffix?: string
  ariaLabel: string
  min?: number
  max?: number
  step?: number
}) {
  const numberInput = useNumberDraft(value, onChange)

  return (
    <label className="tool-inline-number">
      <input
        className="input num"
        type="text"
        inputMode="decimal"
        value={numberInput.value}
        aria-label={ariaLabel}
        onChange={(event) => numberInput.onChange(event.target.value)}
        onFocus={numberInput.onFocus}
        onBlur={numberInput.onBlur}
      />
      {suffix ? <span>{suffix}</span> : null}
    </label>
  )
}

function RangeField({
  id,
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  display,
  disabled,
}: {
  id: string
  label: ReactNode
  value: number
  onChange: (value: number) => void
  min: number
  max: number
  step?: number
  display: string
  disabled?: boolean
}) {
  return (
    <Field
      label={
        <span className="tool-range-label">
          {label}
          <b>{display}</b>
        </span>
      }
      htmlFor={id}
    >
      <input
        id={id}
        className="tool-range"
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </Field>
  )
}

function Tile({
  label,
  value,
  sub,
  tone,
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  tone?: 'good' | 'bad'
}) {
  return (
    <div className="tool-tile">
      <div className="k">{label}</div>
      <div className={`v ${tone ?? ''}`}>{value}</div>
      {sub ? <div className="s">{sub}</div> : null}
    </div>
  )
}

function Delta({
  value,
  locale,
  percent = false,
}: {
  value: number
  locale: Locale
  percent?: boolean
}) {
  return (
    <span className={`tool-delta ${toneOf(value)}`}>
      {percent
        ? signedPercent(value, locale, 1)
        : formatMoney(value, locale, { signed: true })}
    </span>
  )
}

function PreEarningsChart({
  config,
  model,
  be1,
  locale,
}: {
  config: ReturnType<typeof toConfig>
  model: ReturnType<typeof buildModel>
  be1: number | null
  locale: Locale
}) {
  const width = 760
  const height = 320
  const left = 72
  const right = 16
  const top = 18
  const bottom = 38
  const plotWidth = width - left - right
  const plotHeight = height - top - bottom
  const moves = Array.from({ length: 41 }, (_, index) => -40 + index * 2)
  const points = moves.map((move) => ({
    move,
    outcome: evalSold(
      config,
      model.sold,
      config.cov,
      config.P * (1 + move / 100),
    ),
  }))
  const series = [
    { key: 'dHold' as const, color: '#3f6fd1', label: 'Hold' },
    { key: 'dNo' as const, color: '#1f8a65', label: 'Trim' },
    { key: 'dCov' as const, color: '#a06a1f', label: 'Trim + cover' },
  ]
  let lo = 0
  let hi = 0
  for (const point of points) {
    for (const item of series) {
      lo = Math.min(lo, point.outcome[item.key])
      hi = Math.max(hi, point.outcome[item.key])
    }
  }
  const ticks = niceTicks(lo, hi)
  const x = (move: number) => left + ((move + 40) / 80) * plotWidth
  const y = (value: number) =>
    top + ((ticks.hi - value) / (ticks.hi - ticks.lo)) * plotHeight
  const band = config.band * 100
  const bePct = be1 != null && config.P > 0 ? (be1 / config.P - 1) * 100 : null
  const selected = model.mEff * 100
  const unit =
    Math.max(Math.abs(ticks.lo), Math.abs(ticks.hi)) >= 1_000_000 ? 1_000_000 : 1

  return (
    <div className="tool-chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="tool-chart"
        role="img"
        aria-label={'Đường thay đổi tài sản theo biến động giá sau BCTC'}
      >
        {band < 40 ? (
          <>
            <rect
              x={left}
              y={top}
              width={Math.max(0, x(-band) - left)}
              height={plotHeight}
              fill="#b3402f"
              opacity="0.07"
            />
            <rect
              x={x(band)}
              y={top}
              width={Math.max(0, width - right - x(band))}
              height={plotHeight}
              fill="#b3402f"
              opacity="0.07"
            />
          </>
        ) : null}
        {ticks.ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={left}
              x2={width - right}
              y1={y(tick)}
              y2={y(tick)}
              stroke={tick === 0 ? '#9aa6b8' : 'var(--line)'}
              strokeWidth={tick === 0 ? 1.4 : 1}
            />
            <text
              x={left - 8}
              y={y(tick) + 4}
              textAnchor="end"
              className="tool-chart-axis"
            >
              {formatMoney(tick / unit, locale, {
                compact: unit === 1_000_000,
                currency: false,
              })}
              {unit === 1_000_000 ? ' tr' : ''}
            </text>
          </g>
        ))}
        {[-40, -30, -20, -10, 0, 10, 20, 30, 40].map((move) => (
          <text
            key={move}
            x={x(move)}
            y={height - 14}
            textAnchor="middle"
            className="tool-chart-axis"
          >
            {move > 0 ? '+' : ''}
            {move}%
          </text>
        ))}
        {bePct != null && bePct >= -40 && bePct <= 40 ? (
          <line
            x1={x(bePct)}
            x2={x(bePct)}
            y1={top}
            y2={top + plotHeight}
            stroke="#8a5cc7"
            strokeWidth="1.6"
            strokeDasharray="2 3"
          />
        ) : null}
        <line
          x1={x(Math.max(-40, Math.min(40, selected)))}
          x2={x(Math.max(-40, Math.min(40, selected)))}
          y1={top}
          y2={top + plotHeight}
          stroke="var(--ink)"
          strokeWidth="1.4"
          strokeDasharray="5 3"
        />
        {series.map((item) => {
          const d = points
            .map(
              (point, index) =>
                `${index ? 'L' : 'M'}${x(point.move).toFixed(1)},${y(
                  point.outcome[item.key],
                ).toFixed(1)}`,
            )
            .join(' ')
          return (
            <path
              key={item.key}
              d={d}
              fill="none"
              stroke={item.color}
              strokeWidth="2.4"
              strokeDasharray={item.key === 'dCov' ? '6 4' : undefined}
            />
          )
        })}
      </svg>
      <div className="tool-legend">
        <span>
          <i style={{ background: '#3f6fd1' }} /> {'Giữ nguyên'}
        </span>
        <span>
          <i style={{ background: '#1f8a65' }} /> {'Hạ chưa cover'}
        </span>
        <span>
          <i style={{ background: '#a06a1f' }} /> {'Hạ + cover'}
        </span>
        {bePct != null ? (
          <span>
            <i className="dash" /> {'Hòa vốn'}
          </span>
        ) : null}
      </div>
    </div>
  )
}

function pStarText(
  result: PStarResult,
  badProbability: number,
  locale: Locale,
  label: string,
): string {
  if (result.type === 'zero') {
    return `${label}: gần như bằng nhau ở mọi kịch bản.`
  }
  if (result.type === 'always') {
    return `${label}: có lợi ở mọi kịch bản đã nhập.`
  }
  if (result.type === 'never') {
    return `${label}: không có lợi ở kịch bản nào đã nhập.`
  }
  if (result.type === 'above') {
    return `${label}: chỉ có lợi nếu xác suất kịch bản xấu vượt ${plainPercent(result.threshold, locale)} (đang ${plainPercent(badProbability, locale)}).`
  }
  if (result.type === 'below') {
    return `${label}: chỉ có lợi nếu xác suất kịch bản xấu thấp hơn ${plainPercent(result.threshold, locale)} (đang ${plainPercent(badProbability, locale)}).`
  }
  return ''
}

export function PreEarningsPage() {
  const { locale } = useI18n()
  const [inputs, setInputs] = useState<PreEarningsInputs>(loadInputs)
  const [heatMetric, setHeatMetric] = useState<HeatMetric>('cover')

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs))
    } catch {
      // Storage can be unavailable in private mode; the tool still works.
    }
  }, [inputs])

  const config = useMemo(() => toConfig(inputs), [inputs])
  const model = useMemo(() => buildModel(config), [config])
  const scenarioSet = useMemo(() => buildScenarioSet(config), [config])
  const sensitivity = useMemo(() => buildSensitivity(config, model), [config, model])
  const be = useMemo(() => breakEven(config, model), [config, model])
  const suggestion = useMemo(() => suggestTrim(config, model), [config, model])
  const locks = useMemo(() => buildLockTables(config, model), [config, model])
  const comparison = useMemo(() => exitComparison(config, model), [config, model])
  const mv = useMemo(() => mvScan(config, scenarioSet), [config, scenarioSet])
  const heat = useMemo(
    () => buildHeatmap(config, scenarioSet, heatMetric),
    [config, scenarioSet, heatMetric],
  )
  const outcomes = useMemo(
    () =>
      scenarioSet.rows.map((row) =>
        evalSold(config, model.sold, config.cov, row.price),
      ),
    [config, model.sold, scenarioSet],
  )

  const weightSum = scenarioSet.rows.reduce((sum, row) => sum + row.weight, 0)
  const evOf = (key: 'dHold' | 'dNo' | 'dCov' | 'vsNo' | 'vsCov') =>
    scenarioSet.rows.reduce(
      (sum, row, index) => sum + (weightSum > 0 ? row.weight : 0) * outcomes[index][key],
      0,
    )
  const sdOf = (key: 'dHold' | 'dNo' | 'dCov') => {
    const average = evOf(key)
    return Math.sqrt(
      scenarioSet.rows.reduce(
        (sum, row, index) =>
          sum + (weightSum > 0 ? row.weight : 0) * (outcomes[index][key] - average) ** 2,
        0,
      ),
    )
  }
  const activeIndexes = scenarioSet.rows
    .map((row, index) => (row.probability > 0 ? index : -1))
    .filter((index) => index >= 0)
  const worstOf = (key: 'dHold' | 'dNo' | 'dCov' | 'vsNo' | 'vsCov') => {
    const indexes = activeIndexes.length > 0 ? activeIndexes : scenarioSet.rows.map((_, index) => index)
    return Math.min(...indexes.map((index) => outcomes[index][key]))
  }
  const evNo = evOf('vsNo')
  const evCov = evOf('vsCov')
  const evM = scenarioSet.rows.reduce(
    (sum, row) => sum + (weightSum > 0 ? row.weight : 0) * row.move * 100,
    0,
  )
  const evPx = scenarioSet.rows.reduce(
    (sum, row) => sum + (weightSum > 0 ? row.weight : 0) * row.price,
    0,
  )
  const badProbability = (scenarioSet.rows[2]?.weight ?? 0) * 100
  const pNo = pStar(outcomes, scenarioSet, 'vsNo')
  const pCov = pStar(outcomes, scenarioSet, 'vsCov')

  const exitPL = model.sold * (model.exitUnit - config.C)
  const roundTrip = model.buyQty * (model.exitUnit - model.Pc * (1 + config.fee))
  const newAvg =
    model.finalQty > 0
      ? (model.remain * config.C + model.buyQty * model.Pc * (1 + config.fee)) /
        model.finalQty
      : 0
  const avoided = model.sold * (model.Ps - model.post)
  const sellCost = -model.sold * model.Ps * (config.fee + config.tax)
  const buyFee = -model.buyQty * model.Pc * config.fee
  const coverGap = -model.buyQty * (model.Pc - model.post)
  const reconTotal = avoided + sellCost + buyFee + coverGap
  const future = model.post * (1 + config.aft)
  const holdFuture = config.N * future
  const strategyFuture = model.finalQty * future + model.cash

  const set = <K extends keyof PreEarningsInputs>(key: K, value: PreEarningsInputs[K]) =>
    setInputs((current) => ({ ...current, [key]: value }))

  const updateScenario = (index: number, key: 'movePct' | 'probability', value: number) =>
    setInputs((current) => ({
      ...current,
      scenarios: current.scenarios.map((scenario, itemIndex) =>
        itemIndex === index ? { ...scenario, [key]: value } : scenario,
      ),
    }))

  const reset = () => {
    setInputs(DEFAULT_INPUTS)
    try {
      window.localStorage.removeItem(STORAGE_KEY)
    } catch {
      // ignore
    }
  }

  const exportCsv = () => {
    const rows: unknown[][] = []
    const add = (...cells: unknown[]) => rows.push(cells)
    add('THÔNG SỐ', 'Giá trị')
    add('Số cổ phiếu', config.N)
    add('Giá vốn', config.C)
    add('Giá bán dự kiến khi hạ tỷ trọng', config.P)
    add('Tổng danh mục', config.NAV || null)
    add('Tỷ lệ bán thực tế (%)', model.sEff * 100)
    add('Tỷ lệ cover (%)', config.cov * 100)
    add('Giá sau BCTC', model.post)
    add('Giá bán thực tế', model.Ps)
    add('Giá cover thực tế', model.Pc)
    add('Giá sau cover và biến động tiếp theo', future)
    add()
    add('KẾT QUẢ', 'Giá trị')
    add('Cổ phiếu bán', model.sold)
    add('Cổ phiếu cover', model.buyQty)
    add('Tiền thu ròng', model.proceeds)
    add('Tiền mua cover', model.buyCost)
    add('Tiền mặt còn lại', model.cash)
    add('Tổng tài sản nếu giữ', model.hold)
    add('Tổng tài sản sau hạ', model.no)
    add('Tổng tài sản sau cover', model.cv)
    add('Hạ chưa cover - giữ', model.vsNo)
    add('Hạ + cover - giữ', model.vsCov)
    add()
    add('ĐỘ NHẠY', 'Biến động (%)', 'Giá sau BCTC', 'Giữ nguyên', 'Hạ chưa cover', 'Hạ - giữ', 'Cover - giữ')
    for (const row of sensitivity) {
      add(row.movePct, row.price, row.dHold, row.dNo, row.vsNo, row.vsCov)
    }
    add()
    add('KỊCH BẢN', 'Biến động (%)', 'Xác suất (%)', 'Giá', 'Giữ nguyên', 'Hạ chưa cover', 'Hạ + cover')
    scenarioSet.rows.forEach((row, index) => {
      add(row.move * 100, row.probability, row.price, outcomes[index].dHold, outcomes[index].dNo, outcomes[index].dCov)
    })
    const csv = '\ufeff' + rows.map((row) => row.map(csvCell).join(';')).join('\r\n')
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
    downloadBlob(
      `pre-earnings-${stamp}.csv`,
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    )
  }

  const applyMv = () => {
    if (!mv) return
    setInputs((current) => ({ ...current, mode: 'pct', sellPct: mv.pct }))
  }

  const currentWeight =
    config.NAV > 0 && config.NAV >= config.N * config.P
      ? ((config.N * config.P) / config.NAV) * 100
      : null
  const otherAssets = config.NAV - config.N * config.P
  const navAfterTrim =
    config.NAV > 0 ? config.NAV - model.sold * (config.P - model.exitUnit) : 0
  const trimWeight =
    currentWeight != null && navAfterTrim > 0
      ? ((model.remain * config.P) / navAfterTrim) * 100
      : null
  const holdPostWeight =
    currentWeight != null && otherAssets + config.N * model.post > 0
      ? ((config.N * model.post) / (otherAssets + config.N * model.post)) * 100
      : null
  const finalWeight =
    currentWeight != null && otherAssets + model.finalQty * model.post + model.cash > 0
      ? ((model.finalQty * model.post) /
          (otherAssets + model.finalQty * model.post + model.cash)) *
        100
      : null

  const heatSelectedRow = heat.rows.reduce(
    (best, row, index) =>
      Math.abs(row.sellPct - model.sEff * 100) <
      Math.abs(heat.rows[best].sellPct - model.sEff * 100)
        ? index
        : best,
    0,
  )
  const heatSelectedCol = heat.cols.reduce(
    (best, col, index) =>
      Math.abs(col - model.mEff * 100) < Math.abs(heat.cols[best] - model.mEff * 100)
        ? index
        : best,
    0,
  )

  const heatValue = (value: number) => {
    if (heatMetric === 'pct') return signedPercent(value, locale, 1)
    return formatMoney(value, locale, { compact: true, currency: false })
  }
  const heatColor = (value: number) => {
    if (heat.maxAbs <= 0 || Math.abs(value) < 1e-9) return undefined
    const alpha = 0.1 + 0.55 * Math.min(1, Math.abs(value) / heat.maxAbs)
    return value > 0
      ? `rgba(31,138,101,${alpha.toFixed(2)})`
      : `rgba(179,64,47,${alpha.toFixed(2)})`
  }

  return (
    <div className="pre-earnings-page">
      <PageHeader
        title={'Mô phỏng trước BCTC'}
        subtitle={'Đo rủi ro tăng/giảm sau báo cáo tài chính để quyết định hạ hay giữ tỷ trọng, rồi tính lại kết quả sau khi có giá thực tế.'}
        actions={
          <>
            <Button variant="soft" icon="refresh" onClick={reset}>
              {'Khôi phục mặc định'}
            </Button>
            <Button variant="soft" icon="download" onClick={exportCsv}>
              {'Xuất CSV'}
            </Button>
          </>
        }
      />

      <div className="tool-layout">
        <aside className="tool-inputs">
          <Card title={'1. Vị thế hiện tại'}>
            <div className="tool-stack">
              <NumberField
                id="pe-shares"
                label={'Số cổ phiếu đang nắm giữ'}
                value={inputs.shares}
                min={0}
                step={100}
                suffix={'cp'}
                onChange={(value) => set('shares', value)}
              />
              <NumberField
                id="pe-cost"
                label={'Giá vốn TB'}
                value={inputs.cost}
                min={0}
                step={100}
                suffix="đ"
                onChange={(value) => set('cost', value)}
              />
              <NumberField
                id="pe-nav"
                label={'Tổng giá trị danh mục'}
                hint={'Gồm cổ phiếu này và tiền mặt. Cần nhập nếu dùng chế độ tỷ trọng mục tiêu.'}
                value={inputs.nav}
                min={0}
                step={1_000_000}
                suffix="đ"
                onChange={(value) => set('nav', value)}
              />
            </div>
          </Card>

          <Card title={'2. Kế hoạch hạ tỷ trọng'}>
            <div className="tool-stack">
              <Field label={'Cách xác định mức hạ'}>
                <Segmented
                  value={inputs.mode}
                  options={[
                    { value: 'pct', label: 'Tỷ lệ bán' },
                    { value: 'weight', label: 'Tỷ trọng mục tiêu' },
                  ]}
                  onChange={(value) => set('mode', value)}
                  ariaLabel={'Cách xác định mức hạ'}
                  fullWidth
                />
              </Field>
              <NumberField
                id="pe-price"
                label={'Giá bán khi hạ tỷ trọng'}
                hint={'Dùng làm giá bán dự kiến và mốc tính biến động sau BCTC.'}
                value={inputs.price}
                min={0}
                step={100}
                suffix="đ"
                onChange={(value) => set('price', value)}
              />
              {inputs.mode === 'weight' ? (
                <NumberField
                  id="pe-target-weight"
                  label={'Tỷ trọng mục tiêu sau khi hạ'}
                  value={inputs.targetWeightPct}
                  min={0}
                  max={100}
                  step={0.1}
                  suffix="%"
                  onChange={(value) => set('targetWeightPct', value)}
                />
              ) : null}
              <RangeField
                id="pe-sell"
                label={'Tỷ lệ bán trước BCTC'}
                value={inputs.sellPct}
                min={0}
                max={100}
                step={1}
                display={plainPercent(inputs.sellPct, locale)}
                onChange={(value) => set('sellPct', value)}
                disabled={inputs.mode === 'weight'}
              />
              <p className="tool-note">
                {'Bán'} {formatNumber(model.sold, locale)} {'cp'} ({plainPercent(model.sEff * 100, locale)}), {'mua lại'} {formatNumber(model.buyQty, locale)} {'cp'}.
                {model.wNote === 'weight-unavailable'
                  ? ` ${'Chưa đủ tổng danh mục nên tạm dùng tỷ lệ bán.'}`
                  : ''}
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={inputs.lot}
                  onChange={(event) => set('lot', event.target.checked)}
                />
                <span>
                  <strong>{'Làm tròn lô 100 cổ phiếu'}</strong>
                </span>
              </label>
              <RangeField
                id="pe-cover"
                label={'Tỷ lệ cover (mua lại)'}
                value={inputs.coverPct}
                min={0}
                max={100}
                step={1}
                display={plainPercent(inputs.coverPct, locale)}
                onChange={(value) => set('coverPct', value)}
              />
            </div>
          </Card>

          <Card title={'3. Kết quả sau BCTC'}>
            <div className="tool-stack">
              <RangeField
                id="pe-move"
                label={'Biến động giá sau BCTC'}
                value={inputs.movePct}
                min={-40}
                max={40}
                step={1}
                display={signedPercent(inputs.movePct, locale, 0)}
                onChange={(value) => {
                  set('movePct', value)
                  if (inputs.postPrice > 0) set('postPrice', 0)
                }}
              />
              <NumberField
                id="pe-post-price"
                label={'Giá thực tế sau BCTC'}
                hint={'Để trống nếu chỉ mô phỏng.'}
                value={inputs.postPrice}
                min={0}
                step={100}
                suffix="đ"
                onChange={(value) => set('postPrice', value)}
              />
              <RangeField
                id="pe-after"
                label={'Biến động tiếp theo sau khi cover'}
                value={inputs.afterPct}
                min={-30}
                max={30}
                step={1}
                display={signedPercent(inputs.afterPct, locale, 0)}
                onChange={(value) => set('afterPct', value)}
              />
              <div className="tool-grid-2">
                <NumberField
                  id="pe-sell-price"
                  label={'Giá bán thực tế'}
                  value={inputs.sellPrice}
                  min={0}
                  step={100}
                  suffix="đ"
                  onChange={(value) => set('sellPrice', value)}
                />
                <NumberField
                  id="pe-cover-price"
                  label={'Giá cover thực tế'}
                  value={inputs.coverPrice}
                  min={0}
                  step={100}
                  suffix="đ"
                  onChange={(value) => set('coverPrice', value)}
                />
              </div>
              <p className="tool-note">
                {'Để trống giá bán = giá hiện tại; để trống giá cover = giá sau BCTC.'}
              </p>
            </div>
          </Card>

          <Card title={'4. Chi phí và điều kiện thị trường'}>
            <div className="tool-grid-2">
              <NumberField
                id="pe-fee"
                label={'Phí mỗi chiều'}
                value={inputs.feePct}
                min={0}
                step={0.01}
                suffix="%"
                onChange={(value) => set('feePct', value)}
              />
              <NumberField
                id="pe-tax"
                label={'Thuế bán'}
                value={inputs.taxPct}
                min={0}
                step={0.01}
                suffix="%"
                onChange={(value) => set('taxPct', value)}
              />
              <NumberField
                id="pe-band"
                label={'Biên độ giá/phiên'}
                value={inputs.bandPct}
                min={0.1}
                max={50}
                step={0.1}
                suffix="%"
                onChange={(value) => set('bandPct', value)}
              />
              <NumberField
                id="pe-tplus"
                label={'T+ (ngày làm việc)'}
                value={inputs.tPlus}
                min={0}
                step={1}
                suffix={'ngày'}
                onChange={(value) => set('tPlus', value)}
              />
              <NumberField
                id="pe-fill"
                label={'Khớp được khi kẹt giá'}
                value={inputs.fillPct}
                min={0}
                max={100}
                step={1}
                suffix="%"
                onChange={(value) => set('fillPct', value)}
              />
            </div>
            <p className="tool-note">
              {'Biên độ tham khảo: HOSE 7%, HNX 10%, UPCoM 15%. Phí/thuế nên thay bằng mức thực tế của tài khoản.'}
            </p>
          </Card>
        </aside>

        <div className="tool-results">
          <Card
            title={'Kết quả sau BCTC'}
            subtitle={'So sánh giữ nguyên, hạ chưa cover và hạ rồi mua lại.'}
          >
            <div className="tool-tiles">
              <Tile
                label={'Giá sau BCTC'}
                value={formatMoney(model.post, locale)}
                sub={`${signedPercent(model.mEff * 100, locale)} ${'so với giá hiện tại'}`}
                tone={model.mEff > 0 ? 'good' : model.mEff < 0 ? 'bad' : undefined}
              />
              <Tile
                label={'Đã bán'}
                value={`${formatNumber(model.sold, locale)} ${'cp'}`}
                sub={`${'Giá bán'} ${formatMoney(model.Ps, locale)} · ${'thu ròng'} ${formatMoney(model.proceeds, locale)}`}
              />
              <Tile
                label={'Cover'}
                value={`${formatNumber(model.buyQty, locale)} ${'cp'}`}
                sub={`${'Giá'} ${formatMoney(model.Pc, locale)} · ${'chi'} ${formatMoney(model.buyCost, locale)}`}
              />
              <Tile
                label={'Tiền mặt còn lại'}
                value={formatMoney(model.cash, locale)}
                sub={`${'Cổ phiếu sau cover'}: ${formatNumber(model.finalQty, locale)}`}
                tone={model.cash > 0 ? 'good' : model.cash < 0 ? 'bad' : undefined}
              />
              <Tile
                label={'Lãi/lỗ đã chốt'}
                value={<Delta value={exitPL} locale={locale} />}
                sub={`${plainPercent(config.C > 0 ? (model.exitUnit / config.C - 1) * 100 : 0, locale, 1)} ${'trên giá vốn'}`}
                tone={exitPL > 0 ? 'good' : exitPL < 0 ? 'bad' : undefined}
              />
              <Tile
                label={'Vòng bán rồi mua lại'}
                value={<Delta value={roundTrip} locale={locale} />}
                sub={`${'Bán ròng'} ${formatMoney(model.exitUnit, locale)} · ${'mua ròng'} ${formatMoney(model.Pc * (1 + config.fee), locale)}`}
                tone={roundTrip > 0 ? 'good' : roundTrip < 0 ? 'bad' : undefined}
              />
              <Tile
                label={'Giá vốn sau cover'}
                value={formatMoney(newAvg, locale)}
                sub={`${'Trước khi hạ'}: ${formatMoney(config.C, locale)}`}
              />
            </div>

            <div className="tool-chips">
              {currentWeight != null ? (
                <>
                  <span className="tool-chip">
                    {'Tỷ trọng hiện tại'} <b>{plainPercent(currentWeight, locale)}</b>
                  </span>
                  <span className="tool-chip">
                    {'Sau khi hạ'} <b>{trimWeight == null ? '—' : plainPercent(trimWeight, locale)}</b>
                  </span>
                  <span className="tool-chip">
                    {'Sau BCTC + cover'} <b>{finalWeight == null ? '—' : plainPercent(finalWeight, locale)}</b>
                    {holdPostWeight != null ? ` (${'giữ nguyên'} ${plainPercent(holdPostWeight, locale)})` : ''}
                  </span>
                </>
              ) : (
                <span className="tool-chip muted">
                  {'Nhập tổng giá trị danh mục để xem tỷ trọng.'}
                </span>
              )}
            </div>
          </Card>

          <Card
            title={'Điểm hòa vốn'}
            subtitle={'Mức giá sau BCTC mà tại đó hạ tỷ trọng bằng giữ nguyên.'}
          >
            {be.be1 == null ? (
              <p className="tool-note">
                {'Chưa bán cổ phiếu nào nên chưa có điểm hòa vốn. Tăng tỷ lệ bán ở mục 2.'}
              </p>
            ) : (
              <>
                <div className="tool-tiles">
                  <Tile
                    label={'Hòa vốn: hạ chưa cover'}
                    value={formatMoney(be.be1, locale)}
                    sub={`${signedPercent((be.be1 / config.P - 1) * 100, locale, 2)} ${'so với giá hiện tại'}`}
                  />
                  <Tile
                    label={'Hòa vốn: hạ rồi cover'}
                    value={be.be2 == null ? '—' : formatMoney(be.be2, locale)}
                    sub={be.be2 == null ? 'Không xác định' : `${signedPercent((be.be2 / config.P - 1) * 100, locale, 2)} ${'so với giá hiện tại'}`}
                  />
                  <Tile
                    label={'Giá mua lại hòa vốn'}
                    value={be.bePc == null ? '—' : formatMoney(be.bePc, locale)}
                    sub={'Mua lại thấp hơn mức này thì vòng bán rồi mua lại có lãi.'}
                  />
                </div>
                <p className="tool-note">
                  {'Tại giá sau BCTC đang chọn'} {formatMoney(model.post, locale)},{' '}
                  {model.post < be.be1
                    ? 'hạ chưa cover đang có lợi hơn giữ nguyên.'
                    : model.post > be.be1
                      ? 'giữ nguyên đang tốt hơn hạ chưa cover.'
                      : 'hai phương án bằng nhau.'}
                </p>
              </>
            )}
          </Card>

          <Card
            title={'Gợi ý mức hạ theo mức lỗ tối đa'}
            subtitle={'Mức hạ tối thiểu để lỗ ở mức giá đang chọn không vượt ngưỡng.'}
          >
            {suggestion.kind === 'suggest' ? (
              <>
                <p className="tool-note">
                  {'Cần hạ tối thiểu'}{' '}
                  <b>{plainPercent(suggestion.requiredPct ?? 0, locale)}</b>{' '}
                  (~{formatNumber(suggestion.requiredShares ?? 0, locale)}{' '}
                  {'cp'}).{' '}
                  {'Giữ nguyên sẽ lỗ khoảng'}{' '}
                  <span className="tool-delta is-down">
                    {formatMoney(suggestion.lossAtPost, locale)}
                  </span>
                  .
                </p>
                <Button
                  variant="soft"
                  size="sm"
                  onClick={() =>
                    setInputs((current) => ({
                      ...current,
                      mode: 'pct',
                      sellPct: suggestion.requiredPct ?? current.sellPct,
                    }))
                  }
                >
                  {`Áp dụng ${suggestion.requiredPct}%`}
                </Button>
              </>
            ) : (
              <p className="tool-note">
                {suggestion.kind === 'disabled'
                  ? 'Nhập mức lỗ tối đa chấp nhận được để tính mức hạ tối thiểu.'
                  : suggestion.kind === 'no-drop'
                    ? 'Kéo biến động xuống âm hoặc nhập giá thực tế thấp hơn giá hiện tại để tính mức hạ tối thiểu.'
                    : suggestion.kind === 'within-limit'
                      ? `Nếu giá giảm ${signedPercent(model.mEff * 100, locale)} và giữ nguyên, lỗ khoảng ${formatMoney(suggestion.lossAtPost, locale)}, vẫn trong ngưỡng ${formatMoney(suggestion.maxLoss, locale)}. Không cần hạ để giữ trong ngưỡng.`
                      : suggestion.kind === 'cost-too-high'
                        ? 'Mức giảm đang chọn nhỏ hơn chi phí bán; hạ tỷ trọng không giúp giảm lỗ.'
                        : `Ngưỡng ${formatMoney(suggestion.maxLoss, locale)} thấp hơn mức có thể đạt: bán hết vẫn lỗ khoảng ${formatMoney(suggestion.lossAtAll ?? 0, locale)} (chủ yếu do phí, thuế).`}
              </p>
            )}
          </Card>

          <Card
            title={'Độ nhạy theo giá sau BCTC'}
            subtitle={'Thay đổi tài sản so với hôm nay.'}
          >
            <div className="tool-table-wrap">
              <table className="tool-table">
                <thead>
                  <tr>
                    <th>{'Biến động'}</th>
                    <th>{'Giá sau BCTC'}</th>
                    <th>{'Giữ nguyên'}</th>
                    <th>{'Hạ chưa cover'}</th>
                    <th>{'Hạ - giữ'}</th>
                    <th>{'Cover - giữ'}</th>
                  </tr>
                </thead>
                <tbody>
                  {sensitivity.map((row, index) => (
                    <tr key={`${row.movePct}-${index}`} className={row.selected ? 'hl' : undefined}>
                      <td>
                        {row.selected ? `${'Đang chọn'} ` : ''}
                        {signedPercent(row.movePct, locale, 1)}
                      </td>
                      <td>{formatMoney(row.price, locale)}</td>
                      <td><Delta value={row.dHold} locale={locale} /></td>
                      <td><Delta value={row.dNo} locale={locale} /></td>
                      <td><Delta value={row.vsNo} locale={locale} /></td>
                      <td><Delta value={row.vsCov} locale={locale} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PreEarningsChart config={config} model={model} be1={be.be1} locale={locale} />
          </Card>

          <Card
            title={'Kịch bản và kỳ vọng'}
            subtitle={'Nhập xác suất của ba kịch bản; công cụ tự chuẩn hóa về 100%.'}
          >
            <div className="tool-scenario-inputs">
              {inputs.scenarios.map((scenario, index) => (
                <div className="tool-scenario-row" key={index}>
                  <span className="tool-scenario-name">{SCENARIO_NAMES[index]}</span>
                  <InlineNumber
                    value={scenario.movePct}
                    onChange={(value) => updateScenario(index, 'movePct', value)}
                    suffix="%"
                    ariaLabel={`Biến động ${SCENARIO_NAMES[index]}`}
                    min={-99}
                    max={100}
                    step={0.5}
                  />
                  <InlineNumber
                    value={scenario.probability}
                    onChange={(value) => updateScenario(index, 'probability', value)}
                    suffix="%"
                    ariaLabel={`Xác suất ${SCENARIO_NAMES[index]}`}
                    min={0}
                    max={100}
                    step={1}
                  />
                </div>
              ))}
            </div>
            {Math.abs(scenarioSet.total - 100) > 0.01 ? (
              <p className="tool-note is-down">
                {'Tổng xác suất đang là'} {plainPercent(scenarioSet.total, locale)},{' '}
                {'công cụ tự chuẩn hóa khi tính.'}
              </p>
            ) : null}
            <div className="tool-tiles">
              <Tile
                label={'EV: hạ - giữ'}
                value={<Delta value={evNo} locale={locale} />}
                sub={plainPercent((evNo / (config.N * config.P || 1)) * 100, locale, 2)}
                tone={evNo > 0 ? 'good' : evNo < 0 ? 'bad' : undefined}
              />
              <Tile
                label={'EV: cover - giữ'}
                value={<Delta value={evCov} locale={locale} />}
                sub={plainPercent((evCov / (config.N * config.P || 1)) * 100, locale, 2)}
                tone={evCov > 0 ? 'good' : evCov < 0 ? 'bad' : undefined}
              />
              <Tile
                label={'Độ lệch chuẩn: giữ'}
                value={formatMoney(sdOf('dHold'), locale)}
                sub={'Mức dao động giữa các kịch bản'}
              />
              <Tile
                label={'Độ lệch chuẩn: hạ'}
                value={formatMoney(sdOf('dNo'), locale)}
                sub={sdOf('dHold') > 0 ? `${plainPercent((1 - sdOf('dNo') / sdOf('dHold')) * 100, locale, 0)} ${'thấp hơn giữ nguyên'}` : ''}
              />
            </div>
            <div className="tool-table-wrap">
              <table className="tool-table">
                <thead>
                  <tr>
                    <th>{'Kịch bản'}</th>
                    <th>{'Biến động'}</th>
                    <th>{'Xác suất'}</th>
                    <th>{'Giá'}</th>
                    <th>{'Giữ nguyên'}</th>
                    <th>{'Hạ'}</th>
                    <th>{'Cover'}</th>
                    <th>{'Hạ - giữ'}</th>
                    <th>{'Cover - giữ'}</th>
                  </tr>
                </thead>
                <tbody>
                  {scenarioSet.rows.map((row, index) => (
                    <tr key={index}>
                      <td>{SCENARIO_NAMES[index]}</td>
                      <td>{signedPercent(row.move * 100, locale, 1)}</td>
                      <td>{plainPercent(row.probability, locale, 1)}</td>
                      <td>{formatMoney(row.price, locale)}</td>
                      <td><Delta value={outcomes[index].dHold} locale={locale} /></td>
                      <td><Delta value={outcomes[index].dNo} locale={locale} /></td>
                      <td><Delta value={outcomes[index].dCov} locale={locale} /></td>
                      <td><Delta value={outcomes[index].vsNo} locale={locale} /></td>
                      <td><Delta value={outcomes[index].vsCov} locale={locale} /></td>
                    </tr>
                  ))}
                  <tr className="tot">
                    <td>{'Kỳ vọng (EV)'}</td>
                    <td>{signedPercent(evM, locale, 2)}</td>
                    <td>100%</td>
                    <td>{formatMoney(evPx, locale)}</td>
                    <td><Delta value={evOf('dHold')} locale={locale} /></td>
                    <td><Delta value={evOf('dNo')} locale={locale} /></td>
                    <td><Delta value={evOf('dCov')} locale={locale} /></td>
                    <td><Delta value={evNo} locale={locale} /></td>
                    <td><Delta value={evCov} locale={locale} /></td>
                  </tr>
                  <tr>
                    <td>{'Độ lệch chuẩn'}</td>
                    <td />
                    <td />
                    <td />
                    <td>{formatMoney(sdOf('dHold'), locale)}</td>
                    <td>{formatMoney(sdOf('dNo'), locale)}</td>
                    <td>{formatMoney(sdOf('dCov'), locale)}</td>
                    <td />
                    <td />
                  </tr>
                  <tr>
                    <td>{'Kịch bản xấu nhất'}</td>
                    <td />
                    <td />
                    <td />
                    <td><Delta value={worstOf('dHold')} locale={locale} /></td>
                    <td><Delta value={worstOf('dNo')} locale={locale} /></td>
                    <td><Delta value={worstOf('dCov')} locale={locale} /></td>
                    <td><Delta value={worstOf('vsNo')} locale={locale} /></td>
                    <td><Delta value={worstOf('vsCov')} locale={locale} /></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <ul className="tool-read">
              <li>{pStarText(pNo, badProbability, locale, 'Hạ chưa cover')}</li>
              <li>{pStarText(pCov, badProbability, locale, 'Hạ rồi cover')}</li>
            </ul>
            {mv ? (
              <div className="tool-suggest">
                <p>
                  {'Mức hạ gợi ý theo mean-variance (ngại rủi ro ='} {inputs.lambda.toString().replace('.', ',')}):{' '}
                  <b>{mv.pct}%</b> {'vị thế'} (~{formatNumber(mv.sold, locale)} {'cp'}).{' '}
                  {'Đây là điểm cân bằng theo niềm tin bạn nhập, không phải khuyến nghị.'}
                </p>
                <Button variant="soft" size="sm" onClick={applyMv}>
                  {`Áp dụng ${mv.pct}%`}
                </Button>
              </div>
            ) : null}
          </Card>

          <Card
            title={'Bảng 2 chiều'}
            subtitle={'Lợi/hại của việc hạ so với giữ nguyên theo tỷ lệ bán và giá sau BCTC.'}
            actions={
              <Segmented
                value={heatMetric}
                options={[
                  { value: 'cover', label: 'Có cover' },
                  { value: 'trim', label: 'Chưa cover' },
                  { value: 'pct', label: '% vị thế' },
                ]}
                onChange={(value) => setHeatMetric(value)}
                ariaLabel={'Chỉ số heatmap'}
              />
            }
          >
            <div className="tool-table-wrap">
              <table className="tool-table tool-heat">
                <thead>
                  <tr>
                    <th>{'Bán ↓ / Giá →'}</th>
                    {heat.cols.map((col) => (
                      <th key={col}>{signedPercent(col, locale, 0)}</th>
                    ))}
                    <th>{'EV'}</th>
                  </tr>
                </thead>
                <tbody>
                  {heat.rows.map((row, rowIndex) => (
                    <tr key={row.sellPct}>
                      <td className={rowIndex === heatSelectedRow ? 'rowsel' : undefined}>
                        {row.sellPct}% ({formatNumber(row.sold, locale)} {'cp'})
                      </td>
                      {row.values.map((value, colIndex) => (
                        <td
                          key={colIndex}
                          className={rowIndex === heatSelectedRow && colIndex === heatSelectedCol ? 'sel' : undefined}
                          style={{ background: heatColor(value) }}
                        >
                          {heatValue(value)}
                        </td>
                      ))}
                      <td style={{ background: row.ev == null ? undefined : heatColor(row.ev) }}>
                        {row.ev == null ? '—' : heatValue(row.ev)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="tool-note">
              {'Xanh: hạ có lợi hơn giữ nguyên. Đỏ: kém hơn. Ô viền xanh là gần mức đang chọn.'}
            </p>
          </Card>

          <Card
            title={'Kẹt sàn, kẹt trần và T+'}
            subtitle={'Điều gì xảy ra nếu không thoát được hoặc không mua lại được vì giá chạm biên.'}
          >
            <div className="tool-tiles">
              <Tile
                label={'Biên độ / phiên'}
                value={`±${plainPercent(config.band * 100, locale, 1)}`}
                sub={`${formatMoney(config.P * (1 - config.band), locale)} – ${formatMoney(config.P * (1 + config.band), locale)}`}
              />
              <Tile
                label={'Tỷ lệ khớp khi kẹt'}
                value={plainPercent(config.fill * 100, locale, 0)}
                sub={'Phần lệnh giả định khớp được'}
              />
              <Tile
                label={'Cover bị khóa T+'}
                value={`${formatNumber(model.buyQty, locale)} ${'cp'}`}
                sub={model.buyQty > 0 ? `${formatMoney(model.buyQty * model.Pc, locale)} ${'trong'} ${config.tPlus} ${'phiên'}` : 'Chưa cover'}
              />
              <Tile
                label={'Thiệt hại tối đa khi khóa'}
                value={locks.lockLoss > 0 ? formatMoney(-locks.lockLoss, locale, { signed: true }) : '—'}
                sub={locks.lockLoss > 0 ? `${plainPercent(-locks.lockPct, locale)} ${'giá trị phần cover'}` : ''}
                tone={locks.lockLoss > 0 ? 'bad' : undefined}
              />
            </div>

            <h3 className="tool-subhead">{'Kẹt sàn liên tiếp'}</h3>
            <div className="tool-table-wrap">
              <table className="tool-table">
                <thead>
                  <tr>
                    <th>{'Số phiên'}</th>
                    <th>{'Giá'}</th>
                    <th>{'Giữ nguyên'}</th>
                    <th>{'Hạ chưa cover'}</th>
                    <th>{'Hạ - giữ'}</th>
                    <th>{'Không thoát: giữ'}</th>
                    <th>{'Không thoát: hạ'}</th>
                  </tr>
                </thead>
                <tbody>
                  {locks.down.map((row) => (
                    <tr key={row.sessions}>
                      <td>{row.sessions}</td>
                      <td>{formatMoney(row.price, locale)}</td>
                      <td><Delta value={row.dHold} locale={locale} /></td>
                      <td><Delta value={row.dNo} locale={locale} /></td>
                      <td><Delta value={row.vs} locale={locale} /></td>
                      <td>{formatMoney(row.stuckHold, locale)}</td>
                      <td>{formatMoney(row.stuckTrim, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h3 className="tool-subhead">{'Kẹt trần liên tiếp'}</h3>
            <div className="tool-table-wrap">
              <table className="tool-table">
                <thead>
                  <tr>
                    <th>{'Số phiên'}</th>
                    <th>{'Giá'}</th>
                    <th>{'Giữ nguyên'}</th>
                    <th>{'Hạ chưa cover'}</th>
                    <th>{'Hạ + cover'}</th>
                    <th>{'Cover - giữ'}</th>
                    <th>{'Cover chưa mua được'}</th>
                  </tr>
                </thead>
                <tbody>
                  {locks.up.map((row) => (
                    <tr key={row.sessions}>
                      <td>{row.sessions}</td>
                      <td>{formatMoney(row.price, locale)}</td>
                      <td><Delta value={row.dHold} locale={locale} /></td>
                      <td><Delta value={row.dNo} locale={locale} /></td>
                      <td><Delta value={row.dCov} locale={locale} /></td>
                      <td><Delta value={row.vs} locale={locale} /></td>
                      <td>{formatNumber(row.unfilled, locale)} {'cp'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="tool-note">
              {'Cổ phiếu cover chỉ bán được sau T+. Nếu giá đảo chiều trong thời gian này, phần cover không cắt lỗ được.'}
            </p>
          </Card>

          <Card
            title={'So sánh ba phương án'}
            subtitle={'Tại giá sau BCTC đang chọn.'}
          >
            <div className="tool-table-wrap">
              <table className="tool-table">
                <thead>
                  <tr>
                    <th>{'Chỉ tiêu'}</th>
                    <th>{'Giữ nguyên'}</th>
                    <th>{'Hạ chưa cover'}</th>
                    <th>{'Hạ + cover'}</th>
                    <th>{'Chênh lệch'}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{'Số cổ phiếu'}</td>
                    <td>{formatNumber(config.N, locale)}</td>
                    <td>{formatNumber(model.remain, locale)}</td>
                    <td>{formatNumber(model.finalQty, locale)}</td>
                    <td>—</td>
                  </tr>
                  <tr>
                    <td>{'Giá trị cổ phiếu'}</td>
                    <td>{formatMoney(model.hold, locale)}</td>
                    <td>{formatMoney(model.remain * model.post, locale)}</td>
                    <td>{formatMoney(model.finalQty * model.post, locale)}</td>
                    <td>—</td>
                  </tr>
                  <tr>
                    <td>{'Tiền mặt từ giao dịch'}</td>
                    <td>0 đ</td>
                    <td>{formatMoney(model.proceeds, locale)}</td>
                    <td>{formatMoney(model.cash, locale)}</td>
                    <td>—</td>
                  </tr>
                  <tr>
                    <td>{'Tổng tài sản'}</td>
                    <td>{formatMoney(model.hold, locale)}</td>
                    <td>{formatMoney(model.no, locale)}</td>
                    <td>{formatMoney(model.cv, locale)}</td>
                    <td>—</td>
                  </tr>
                  <tr>
                    <td>{'Lãi/lỗ so với giá vốn'}</td>
                    <td><Delta value={model.hold - config.N * config.C} locale={locale} /></td>
                    <td><Delta value={model.no - config.N * config.C} locale={locale} /></td>
                    <td><Delta value={model.cv - config.N * config.C} locale={locale} /></td>
                    <td>—</td>
                  </tr>
                  <tr className="tot">
                    <td>{'Chênh lệch so với giữ'}</td>
                    <td>0 đ</td>
                    <td><Delta value={model.vsNo} locale={locale} /></td>
                    <td><Delta value={model.vsCov} locale={locale} /></td>
                    <td>—</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <h3 className="tool-subhead">{'Phần đã bán: bán hay giữ?'}</h3>
            <div className="tool-table-wrap">
              <table className="tool-table">
                <thead>
                  <tr>
                    <th>{'Chỉ tiêu'}</th>
                    <th>{'Giữ lại'}</th>
                    <th>{'Bán'}</th>
                    <th>{'Bán - giữ'}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{'Giá mỗi cổ phiếu'}</td>
                    <td>{formatMoney(comparison.holdUnit, locale)}</td>
                    <td>{formatMoney(comparison.exitUnit, locale)}</td>
                    <td><Delta value={comparison.exitUnit - comparison.holdUnit} locale={locale} /></td>
                  </tr>
                  <tr>
                    <td>{'Tổng giá trị phần này'}</td>
                    <td>{formatMoney(comparison.holdValue, locale)}</td>
                    <td>{formatMoney(comparison.exitValue, locale)}</td>
                    <td><Delta value={comparison.exitValue - comparison.holdValue} locale={locale} /></td>
                  </tr>
                  <tr>
                    <td>{'Lãi/lỗ so với giá vốn'}</td>
                    <td><Delta value={comparison.holdPL} locale={locale} /></td>
                    <td><Delta value={comparison.exitPL} locale={locale} /></td>
                    <td><Delta value={comparison.exitPL - comparison.holdPL} locale={locale} /></td>
                  </tr>
                  <tr className="tot">
                    <td>{'Tỷ suất lãi/lỗ'}</td>
                    <td>{signedPercent(comparison.holdPct, locale, 2)}</td>
                    <td>{signedPercent(comparison.exitPct, locale, 2)}</td>
                    <td>{signedPercent(comparison.exitPct - comparison.holdPct, locale, 2)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <h3 className="tool-subhead">{'Đối chiếu lợi/hại so với giữ nguyên'}</h3>
            <div className="tool-table-wrap">
              <table className="tool-table">
                <tbody>
                  <tr><td>{'Tránh thiệt hại / bỏ lỡ tăng giá trên phần đã bán'}</td><td><Delta value={avoided} locale={locale} /></td></tr>
                  <tr><td>{'Phí và thuế khi bán'}</td><td><Delta value={sellCost} locale={locale} /></td></tr>
                  <tr><td>{'Phí khi mua lại'}</td><td><Delta value={buyFee} locale={locale} /></td></tr>
                  <tr><td>{'Chênh giá cover so với giá sau BCTC'}</td><td><Delta value={coverGap} locale={locale} /></td></tr>
                  <tr className="tot"><td>{'Tổng lợi/hại so với giữ nguyên'}</td><td><Delta value={reconTotal} locale={locale} /></td></tr>
                </tbody>
              </table>
            </div>

            <h3 className="tool-subhead">{'Sau cover và biến động tiếp theo'}</h3>
            <div className="tool-table-wrap">
              <table className="tool-table">
                <thead>
                  <tr>
                    <th>{'Chỉ tiêu'}</th>
                    <th>{'Giữ nguyên'}</th>
                    <th>{'Chiến lược'}</th>
                    <th>{'Chênh lệch'}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{'Giá đánh giá'}</td>
                    <td>{formatMoney(future, locale)}</td>
                    <td>{formatMoney(future, locale)}</td>
                    <td>—</td>
                  </tr>
                  <tr>
                    <td>{'Tổng tài sản'}</td>
                    <td>{formatMoney(holdFuture, locale)}</td>
                    <td>{formatMoney(strategyFuture, locale)}</td>
                    <td><Delta value={strategyFuture - holdFuture} locale={locale} /></td>
                  </tr>
                  <tr>
                    <td>{'Lãi/lỗ so với giá vốn'}</td>
                    <td><Delta value={holdFuture - config.N * config.C} locale={locale} /></td>
                    <td><Delta value={strategyFuture - config.N * config.C} locale={locale} /></td>
                    <td><Delta value={strategyFuture - holdFuture} locale={locale} /></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>
          <PreEarningsExtras
            inputs={inputs}
            config={config}
            model={model}
            scenarioSet={scenarioSet}
            setInputs={setInputs}
            locale={locale}
            maxLossField={
              <NumberField
                id="pe-max-loss"
                label={'Mức lỗ tối đa chấp nhận được'}
                hint={'0 = tắt gợi ý.'}
                value={inputs.maxLoss}
                min={0}
                step={1_000_000}
                suffix="đ"
                onChange={(value) => set('maxLoss', value)}
              />
            }
          />
        </div>
      </div>
    </div>
  )
}
