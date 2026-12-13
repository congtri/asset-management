import { useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { Button, Card } from './ui'
import {
  evalSold,
  soldByWeight,
  soldQty,
  type PreEarningsConfig,
  type PreEarningsInputs,
  type PreEarningsModel,
  type ScenarioSet,
} from '../domain/preEarnings'
import type { Locale } from '../domain/types'
import { formatMoney, formatNumber, parseSignedNumberInput } from '../domain/money'
import { downloadBlob } from '../lib/download'

const KEY = 'asset-ledger.preEarnings.v1'

interface Plan {
  id: string
  name: string
  mode: PreEarningsInputs['mode']
  sellPct: number
  targetWeightPct: number
  coverPct: number
}

interface Holding {
  id: string
  ticker: string
  shares: number
  cost: number
  price: number
  sellPct: number
  coverPct: number
  movePct: number | null
}

interface JournalEntry {
  id: string
  date: string
  ticker: string
  note: string
  shares: number
  cost: number
  sold: number
  sellPrice: number
  coverQty: number
  coverPrice: number
  postPrice: number
  movePct: number
  trimDelta: number
  coverDelta: number
  expectedDelta: number | null
}

const HOLDING_FIELD_LABELS: Record<'shares' | 'cost' | 'price' | 'sellPct' | 'coverPct' | 'movePct', string> = {
  shares: 'Số CP',
  cost: 'Giá vốn',
  price: 'Giá hiện tại',
  sellPct: '% bán',
  coverPct: '% cover',
  movePct: 'Biến động riêng %',
}

function makeId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

function todayLocal(): string {
  const date = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function readArray<T>(key: string, isItem: (value: unknown) => value is T): T[] {
  if (typeof window === 'undefined') return []
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key) ?? '[]')
    return Array.isArray(value) ? value.filter(isItem) : []
  } catch {
    return []
  }
}

function isPlan(value: unknown): value is Plan {
  if (typeof value !== 'object' || value === null) return false
  const plan = value as Partial<Plan>
  return (
    typeof plan.id === 'string' &&
    typeof plan.name === 'string' &&
    (plan.mode === 'pct' || plan.mode === 'weight') &&
    Number.isFinite(plan.sellPct) &&
    Number.isFinite(plan.targetWeightPct) &&
    Number.isFinite(plan.coverPct)
  )
}

function isHolding(value: unknown): value is Holding {
  if (typeof value !== 'object' || value === null) return false
  const holding = value as Partial<Holding>
  return (
    typeof holding.id === 'string' &&
    typeof holding.ticker === 'string' &&
    Number.isFinite(holding.shares) &&
    Number.isFinite(holding.cost) &&
    Number.isFinite(holding.price) &&
    Number.isFinite(holding.sellPct) &&
    Number.isFinite(holding.coverPct) &&
    (holding.movePct === null || Number.isFinite(holding.movePct))
  )
}

function isJournalEntry(value: unknown): value is JournalEntry {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as Partial<JournalEntry>
  return (
    typeof entry.id === 'string' &&
    typeof entry.date === 'string' &&
    typeof entry.ticker === 'string' &&
    typeof entry.note === 'string' &&
    [
      entry.shares,
      entry.cost,
      entry.sold,
      entry.sellPrice,
      entry.coverQty,
      entry.coverPrice,
      entry.postPrice,
      entry.movePct,
      entry.trimDelta,
      entry.coverDelta,
    ].every(Number.isFinite) &&
    (entry.expectedDelta === null || Number.isFinite(entry.expectedDelta))
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validInputs(value: unknown): Partial<PreEarningsInputs> | null {
  if (!isRecord(value)) return null
  const result: Partial<PreEarningsInputs> = {}
  const numericKeys: Array<keyof PreEarningsInputs> = [
    'shares',
    'cost',
    'price',
    'nav',
    'sellPct',
    'targetWeightPct',
    'coverPct',
    'maxLoss',
    'movePct',
    'postPrice',
    'afterPct',
    'sellPrice',
    'coverPrice',
    'feePct',
    'taxPct',
    'bandPct',
    'tPlus',
    'fillPct',
    'lambda',
  ]
  for (const key of numericKeys) {
    const field = value[key]
    if (field !== undefined) {
      if (typeof field !== 'number' || !Number.isFinite(field)) return null
      Object.assign(result, { [key]: field })
    }
  }
  if (value.mode !== undefined) {
    if (value.mode !== 'pct' && value.mode !== 'weight') return null
    result.mode = value.mode
  }
  if (value.lot !== undefined) {
    if (typeof value.lot !== 'boolean') return null
    result.lot = value.lot
  }
  if (value.scenarios !== undefined) {
    if (
      !Array.isArray(value.scenarios) ||
      value.scenarios.length !== 3 ||
      !value.scenarios.every(
        (scenario) =>
          isRecord(scenario) &&
          typeof scenario.movePct === 'number' &&
          Number.isFinite(scenario.movePct) &&
          typeof scenario.probability === 'number' &&
          Number.isFinite(scenario.probability),
      )
    ) {
      return null
    }
    result.scenarios = value.scenarios.map((scenario) => ({
      movePct: (scenario as { movePct: number }).movePct,
      probability: (scenario as { probability: number }).probability,
    }))
  }
  return result
}

function csvCell(value: unknown): string {
  if (value == null) return ''
  if (typeof value === 'number') return String(Math.round(value * 100) / 100)
  return `"${String(value).replace(/"/g, '""')}"`
}

function signedDelta(value: number, locale: Locale): string {
  return formatMoney(value, locale, { signed: true })
}

function MiniInput({
  value,
  onChange,
  label,
  type = 'number',
  id,
  placeholder,
}: {
  value: string | number
  onChange: (value: string) => void
  label: string
  type?: 'text' | 'number' | 'date'
  id?: string
  placeholder?: string
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [draft, setDraft] = useState(() =>
    typeof value === 'number' ? formatNumber(value, 'vi', 4) : '',
  )

  useEffect(() => {
    if (type === 'number' && !isEditing) {
      setDraft(typeof value === 'number' ? formatNumber(value, 'vi', 4) : '')
    }
  }, [isEditing, type, value])

  return (
    <input
      id={id}
      className="input tool-extra-input"
      type={type === 'number' ? 'text' : type}
      inputMode={type === 'number' ? 'decimal' : undefined}
      value={type === 'number' ? draft : value}
      aria-label={label}
      placeholder={placeholder}
      onChange={(event) => {
        const next = event.target.value
        if (type === 'number') {
          const isAppending = draft !== '' && next.startsWith(draft) && next.length > draft.length
          const stripped = next.replace(/\./g, '')
          const directValue = parseSignedNumberInput(isAppending ? stripped : next)
          const numericValue = directValue ?? parseSignedNumberInput(stripped)
          const draftValue =
            next === ''
              ? ''
              : next.endsWith('.') || next.endsWith(',')
                ? next
                : numericValue !== null && (isAppending || directValue === null)
                  ? String(numericValue)
                  : next
          setDraft(draftValue)
          onChange(isAppending || directValue === null ? stripped : next)
        } else {
          onChange(next)
        }
      }}
      onFocus={
        type === 'number'
          ? () => setIsEditing(true)
          : undefined
      }
      onBlur={type === 'number' ? () => setIsEditing(false) : undefined}
    />
  )
}

export function PreEarningsExtras({
  inputs,
  config,
  model,
  scenarioSet,
  setInputs,
  locale,
  maxLossField,
}: {
  inputs: PreEarningsInputs
  config: PreEarningsConfig
  model: PreEarningsModel
  scenarioSet: ScenarioSet
  setInputs: Dispatch<SetStateAction<PreEarningsInputs>>
  locale: Locale
  maxLossField: ReactNode
}) {
  const [plans, setPlans] = useState<Plan[]>(() => readArray(`${KEY}.plans`, isPlan).slice(0, 6))
  const [holdings, setHoldings] = useState<Holding[]>(() =>
    readArray(`${KEY}.portfolio`, isHolding),
  )
  const [journal, setJournal] = useState<JournalEntry[]>(() =>
    readArray(`${KEY}.journal`, isJournalEntry),
  )
  const [planName, setPlanName] = useState('')
  const [ticker, setTicker] = useState('')
  const [journalDate, setJournalDate] = useState(todayLocal)
  const [journalNote, setJournalNote] = useState('')
  const [commonMove, setCommonMove] = useState(() => {
    try {
      const saved = Number(window.localStorage.getItem(`${KEY}.portfolioMove`))
      return Number.isFinite(saved) && window.localStorage.getItem(`${KEY}.portfolioMove`) !== null
        ? saved
        : -7
    } catch {
      return -7
    }
  })
  const [message, setMessage] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    try {
      window.localStorage.setItem(`${KEY}.plans`, JSON.stringify(plans))
      window.localStorage.setItem(`${KEY}.portfolio`, JSON.stringify(holdings))
      window.localStorage.setItem(`${KEY}.journal`, JSON.stringify(journal))
      window.localStorage.setItem(`${KEY}.portfolioMove`, String(commonMove))
    } catch {
      // The simulator remains usable when browser storage is unavailable.
    }
  }, [plans, holdings, journal, commonMove])

  const planRows = useMemo(() => {
    const savedPlans: Array<Plan | null> = [
      null,
      ...plans,
    ]
    return savedPlans.map((plan, index) => {
      const sold = plan
        ? plan.mode === 'weight'
          ? soldByWeight({
              ...config,
              targetW: Math.min(100, Math.max(0, plan.targetWeightPct)) / 100,
            }) ?? soldQty(config, Math.min(100, Math.max(0, plan.sellPct)) / 100)
          : soldQty(config, Math.min(100, Math.max(0, plan.sellPct)) / 100)
        : model.sold
      const coverPct = plan ? Math.min(100, Math.max(0, plan.coverPct)) : inputs.coverPct
      const result = evalSold(config, sold, coverPct / 100, model.post)
      const scenarioResults = scenarioSet.rows.map((row) =>
        evalSold(config, sold, coverPct / 100, row.price),
      )
      const expected = scenarioSet.total > 0
        ? scenarioSet.rows.reduce(
            (sum, row, rowIndex) => sum + row.weight * scenarioResults[rowIndex].vsNo,
            0,
          )
        : null
      const active = scenarioSet.rows
        .map((row, rowIndex) => (row.probability > 0 ? scenarioResults[rowIndex].dNo : null))
        .filter((value): value is number => value !== null)
      return {
        plan,
        key: plan?.id ?? 'current',
        name: plan?.name ?? 'Kế hoạch hiện tại',
        sold,
        result,
        expected,
        worst: Math.min(...(active.length ? active : scenarioResults.map((item) => item.dNo))),
        selected: index === 0,
      }
    })
  }, [config, inputs.coverPct, locale, model, plans, scenarioSet])

  const portfolioResults = useMemo(() => {
    const calculate = (holding: Holding, forcedMove?: number) => {
      const holdingConfig: PreEarningsConfig = {
        ...config,
        N: Math.max(0, holding.shares),
        C: Math.max(0, holding.cost),
        P: Math.max(0, holding.price),
        NAV: 0,
        s: Math.min(100, Math.max(0, holding.sellPct)) / 100,
        mode: 'pct',
        cov: Math.min(100, Math.max(0, holding.coverPct)) / 100,
        sellPx: 0,
      }
      const sold = soldQty(holdingConfig, holdingConfig.s)
      const move = forcedMove ?? (holding.movePct ?? commonMove) / 100
      const price = holdingConfig.P * (1 + Math.max(-99, move))
      return {
        holding,
        move,
        sold,
        outcome: evalSold(holdingConfig, sold, holdingConfig.cov, price),
      }
    }
    const rows = holdings.map((holding) => calculate(holding))
    const totals = rows.reduce(
      (sum, row) => ({
        value: sum.value + row.holding.shares * row.holding.price,
        dHold: sum.dHold + row.outcome.dHold,
        dNo: sum.dNo + row.outcome.dNo,
        dCov: sum.dCov + row.outcome.dCov,
        vsNo: sum.vsNo + row.outcome.vsNo,
        vsCov: sum.vsCov + row.outcome.vsCov,
      }),
      { value: 0, dHold: 0, dNo: 0, dCov: 0, vsNo: 0, vsCov: 0 },
    )
    const shocks = [-15, -10, -7, -5, 0, 5, 7, 10].map((move) => {
      const results = holdings.map((holding) => calculate(holding, move / 100).outcome)
      return {
        move,
        dHold: results.reduce((sum, item) => sum + item.dHold, 0),
        dNo: results.reduce((sum, item) => sum + item.dNo, 0),
        dCov: results.reduce((sum, item) => sum + item.dCov, 0),
        vsNo: results.reduce((sum, item) => sum + item.vsNo, 0),
        vsCov: results.reduce((sum, item) => sum + item.vsCov, 0),
      }
    })
    return { rows, totals, shocks }
  }, [commonMove, config, holdings])

  const logStats = useMemo(() => {
    const count = journal.length
    if (count === 0) return null
    const withExpected = journal.filter((entry) => entry.expectedDelta !== null)
    return {
      count,
      trimWins: journal.filter((entry) => entry.trimDelta > 0).length,
      coverWins: journal.filter((entry) => entry.coverDelta > 0).length,
      trimTotal: journal.reduce((sum, entry) => sum + entry.trimDelta, 0),
      coverTotal: journal.reduce((sum, entry) => sum + entry.coverDelta, 0),
      expectedAverage: withExpected.length
        ? withExpected.reduce((sum, entry) => sum + (entry.expectedDelta ?? 0), 0) /
          withExpected.length
        : null,
      actualAverage: withExpected.length
        ? withExpected.reduce((sum, entry) => sum + entry.trimDelta, 0) / withExpected.length
        : null,
      expectedCount: withExpected.length,
    }
  }, [journal])

  const savePlan = () => {
    if (plans.length >= 6) {
      setMessage('Đã đủ 6 kế hoạch; hãy xóa bớt trước khi lưu.')
      return
    }
    const plan: Plan = {
      id: makeId(),
      name:
        planName.trim() ||
        (inputs.mode === 'weight'
          ? `Tỷ trọng ${inputs.targetWeightPct}%`
          : `Bán ${inputs.sellPct}%`) +
          ` · ${'cover'} ${inputs.coverPct}%`,
      mode: inputs.mode,
      sellPct: inputs.sellPct,
      targetWeightPct: inputs.targetWeightPct,
      coverPct: inputs.coverPct,
    }
    setPlans((current) => [...current, plan])
    setPlanName('')
    setMessage('Đã lưu kế hoạch.')
  }

  const applyPlan = (plan: Plan) => {
    setInputs((current) => ({
      ...current,
      mode: plan.mode,
      sellPct: plan.sellPct,
      targetWeightPct: plan.targetWeightPct,
      coverPct: plan.coverPct,
    }))
  }

  const updateHolding = (id: string, field: keyof Holding, raw: string) => {
    setHoldings((current) =>
      current.map((holding) => {
        if (holding.id !== id) return holding
        if (field === 'ticker') return { ...holding, ticker: raw }
        const value =
          raw.trim() === ''
            ? field === 'movePct'
              ? null
              : 0
            : parseSignedNumberInput(raw)
        if (value === null && field !== 'movePct') return holding
        return {
          ...holding,
          [field]: value,
        }
      }),
    )
  }

  const addHolding = (useCurrent = false) => {
    if (useCurrent) {
      setHoldings((current) => [
        ...current,
        {
          id: makeId(),
          ticker: ticker.trim().toUpperCase(),
          shares: inputs.shares,
          cost: inputs.cost,
          price: inputs.price,
          sellPct: model.sEff * 100,
          coverPct: inputs.coverPct,
          movePct: null,
        },
      ])
      return
    }
    setHoldings((current) => [
      ...current,
      {
        id: makeId(),
        ticker: '',
        shares: 0,
        cost: 0,
        price: 0,
        sellPct: 30,
        coverPct: 100,
        movePct: null,
      },
    ])
  }

  const addJournalEntry = () => {
    if (inputs.postPrice <= 0) {
      setMessage('Hãy nhập giá thực tế sau BCTC trước khi ghi nhật ký.')
      return
    }
    if (model.sold <= 0) {
      setMessage('Kế hoạch hiện tại chưa bán cổ phiếu nào.')
      return
    }
    const expectedDelta = scenarioSet.total > 0
      ? scenarioSet.rows.reduce(
          (sum, row) => sum + row.weight * evalSold(config, model.sold, config.cov, row.price).vsNo,
          0,
        )
      : null
    setJournal((current) => [
      {
        id: makeId(),
        date: journalDate,
        ticker: ticker.trim().toUpperCase() || '(không mã)',
        note: journalNote.trim(),
        shares: config.N,
        cost: config.C,
        sold: model.sold,
        sellPrice: model.Ps,
        coverQty: model.buyQty,
        coverPrice: model.Pc,
        postPrice: model.post,
        movePct: model.mEff * 100,
        trimDelta: model.vsNo,
        coverDelta: model.vsCov,
        expectedDelta,
      },
      ...current,
    ])
    setJournalNote('')
    setMessage('Đã ghi kết quả vào nhật ký.')
  }

  const exportJournalCsv = () => {
    const rows: unknown[][] = [
      [
        'Ngày',
        'Mã',
        'Số cổ phiếu',
        'Giá vốn',
        'Cổ phiếu bán',
        'Giá bán',
        'Cổ phiếu cover',
        'Giá cover',
        'Giá sau BCTC',
        'Biến động (%)',
        'Hạ chưa cover - giữ',
        'Hạ + cover - giữ',
        'EV dự kiến',
        'Ghi chú',
      ],
      ...journal.map((entry) => [
        entry.date,
        entry.ticker,
        entry.shares,
        entry.cost,
        entry.sold,
        entry.sellPrice,
        entry.coverQty,
        entry.coverPrice,
        entry.postPrice,
        entry.movePct,
        entry.trimDelta,
        entry.coverDelta,
        entry.expectedDelta,
        entry.note,
      ]),
    ]
    downloadBlob(
      'pre-earnings-journal.csv',
      new Blob(['\ufeff', rows.map((row) => row.map(csvCell).join(',')).join('\r\n')], {
        type: 'text/csv;charset=utf-8',
      }),
    )
  }

  const exportBackup = () => {
    const backup = { v: 3, inputs, plans, portfolio: holdings, portfolioMove: commonMove, journal }
    downloadBlob(
      `pre-earnings-backup-${new Date().toISOString().slice(0, 10)}.json`,
      new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }),
    )
    setMessage('Đã tải bản sao lưu.')
  }

  const restoreBackup = async (file: File | undefined) => {
    if (!file) return
    try {
      const parsed: unknown = JSON.parse(await file.text())
      if (!isRecord(parsed) || parsed.v !== 3) throw new Error('Unsupported backup format.')
      const restoredInputs = parsed.inputs === undefined ? null : validInputs(parsed.inputs)
      if (parsed.inputs !== undefined && restoredInputs === null) {
        throw new Error('The saved inputs are invalid.')
      }
      const restoredPlans = parsed.plans === undefined
        ? null
        : Array.isArray(parsed.plans) && parsed.plans.every(isPlan)
          ? parsed.plans.slice(0, 6)
          : null
      const restoredHoldings = parsed.portfolio === undefined
        ? null
        : Array.isArray(parsed.portfolio) && parsed.portfolio.every(isHolding)
          ? parsed.portfolio
          : null
      const restoredJournal = parsed.journal === undefined
        ? null
        : Array.isArray(parsed.journal) && parsed.journal.every(isJournalEntry)
          ? parsed.journal
          : null
      const restoredMove =
        parsed.portfolioMove === undefined
          ? null
          : typeof parsed.portfolioMove === 'number' && Number.isFinite(parsed.portfolioMove)
            ? parsed.portfolioMove
            : null
      if (
        (parsed.plans !== undefined && restoredPlans === null) ||
        (parsed.portfolio !== undefined && restoredHoldings === null) ||
        (parsed.journal !== undefined && restoredJournal === null) ||
        (parsed.portfolioMove !== undefined && restoredMove === null)
      ) {
        throw new Error('The saved plans, portfolio, or journal are invalid.')
      }
      if (restoredInputs) {
        setInputs((current) => ({ ...current, ...restoredInputs }))
      }
      if (restoredPlans) setPlans(restoredPlans)
      if (restoredHoldings) setHoldings(restoredHoldings)
      if (restoredJournal) setJournal(restoredJournal)
      if (restoredMove !== null) setCommonMove(restoredMove)
      setMessage('Đã khôi phục dữ liệu từ file.')
    } catch (error) {
      setMessage(
        'Không thể khôi phục: file không hợp lệ hoặc không tương thích.',
      )
      console.error('Unable to restore pre-earnings backup.', error)
    }
  }

  const removeHolding = (id: string) =>
    setHoldings((current) => current.filter((holding) => holding.id !== id))
  const removePlan = (id: string) =>
    setPlans((current) => current.filter((plan) => plan.id !== id))
  const removeJournalEntry = (id: string) =>
    setJournal((current) => current.filter((entry) => entry.id !== id))

  return (
    <>
      <nav className="tool-extra-nav" aria-label={'Các phần bổ sung'}>
        {[
          ['plans', 'G · Kế hoạch'],
          ['portfolio', 'H · Nhiều mã'],
          ['journal', 'I · Nhật ký'],
          ['guide', 'J · Cách đọc'],
        ].map(([id, label]) => (
          <a key={id} href={`#pre-earnings-${id}`}>{label}</a>
        ))}
        <Button variant="soft" size="sm" onClick={exportBackup}>
          {'Sao lưu JSON'}
        </Button>
        <Button variant="soft" size="sm" onClick={() => fileInput.current?.click()}>
          {'Khôi phục JSON'}
        </Button>
        <input
          ref={fileInput}
          className="visually-hidden"
          type="file"
          accept="application/json,.json"
          onChange={(event) => {
            void restoreBackup(event.currentTarget.files?.[0])
            event.currentTarget.value = ''
          }}
        />
      </nav>
      {message ? <p className="tool-note" role="status">{message}</p> : null}

      <section id="pre-earnings-plans" className="tool-extra-section">
        <Card
          title={'G. So sánh nhiều kế hoạch'}
          subtitle={'Lưu tối đa 6 phương án và so sánh chúng trên cùng vị thế, giá và kịch bản.'}
        >
          <div className="tool-extra-toolbar">
            <MiniInput
              type="text"
              value={planName}
              label={'Tên kế hoạch'}
              onChange={setPlanName}
            />
            <Button onClick={savePlan} disabled={plans.length >= 6}>
              {'Lưu kế hoạch hiện tại'}
            </Button>
            <span className="tool-note">{plans.length}/6</span>
          </div>
          <div className="tool-table-wrap">
            <table className="tool-table">
              <thead>
                <tr>
                  <th>{'Kế hoạch'}</th>
                  <th>{'Bán'}</th>
                  <th>{'Cover'}</th>
                  <th>{'Hạ - giữ (giá chọn)'}</th>
                  <th>{'Cover - giữ'}</th>
                  <th>EV</th>
                  <th>{'Kịch bản xấu nhất'}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {planRows.map((row) => (
                  <tr key={row.key} className={row.selected ? 'hl' : undefined}>
                    <td>{row.name}</td>
                    <td>{formatNumber(row.sold, locale)}</td>
                    <td>{formatNumber(row.result.buyQty, locale)}</td>
                    <td><span className={`tool-delta ${row.result.vsNo > 0 ? 'is-up' : row.result.vsNo < 0 ? 'is-down' : ''}`}>{signedDelta(row.result.vsNo, locale)}</span></td>
                    <td><span className={`tool-delta ${row.result.vsCov > 0 ? 'is-up' : row.result.vsCov < 0 ? 'is-down' : ''}`}>{signedDelta(row.result.vsCov, locale)}</span></td>
                    <td>{row.expected === null ? '—' : signedDelta(row.expected, locale)}</td>
                    <td>{signedDelta(row.worst, locale)}</td>
                    <td>
                      {row.plan ? (
                        <div className="tool-extra-actions">
                          <Button variant="soft" size="sm" onClick={() => applyPlan(row.plan!)}>
                            {'Tải'}
                          </Button>
                          <Button variant="danger" size="sm" onClick={() => removePlan(row.plan!.id)}>
                            {'Xóa'}
                          </Button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </section>

      <section id="pre-earnings-portfolio" className="tool-extra-section">
        <Card
          title={'H. Nhiều mã cùng lúc'}
          subtitle={'Ước tính tác động tổng thể và mô phỏng cú sốc giá chung cho các mã sắp có BCTC.'}
          actions={
            <div className="tool-extra-actions">
              <Button variant="soft" size="sm" onClick={() => addHolding()}>
                {'Thêm dòng'}
              </Button>
              <Button variant="soft" size="sm" onClick={() => addHolding(true)}>
                {'Thêm mã đang mô phỏng'}
              </Button>
              <Button variant="danger" size="sm" onClick={() => setHoldings([])}>
                {'Xóa hết'}
              </Button>
            </div>
          }
        >
          <div className="tool-extra-toolbar tool-extra-toolbar--holdings">
            <div className="tool-extra-control">
              <label className="tool-note" htmlFor="pre-earnings-ticker">
                {'Mã cho nhật ký / dòng hiện tại'}
              </label>
              <MiniInput
                id="pre-earnings-ticker"
                type="text"
                value={ticker}
                label={'Mã cổ phiếu'}
                onChange={setTicker}
              />
            </div>
            {maxLossField}
            <div className="tool-extra-control">
              <label className="tool-note" htmlFor="pre-earnings-shock">
                {'Biến động chung (%)'}
              </label>
              <MiniInput
                id="pre-earnings-shock"
                value={commonMove}
                label={'Biến động chung'}
                onChange={(value) => {
                  const parsed = value.trim() === '' ? 0 : parseSignedNumberInput(value)
                  if (parsed !== null) setCommonMove(parsed)
                }}
              />
            </div>
          </div>
          <div className="tool-table-wrap">
            <table className="tool-table tool-holdings-table">
              <thead>
                <tr>
                  <th>{'Mã'}</th>
                  <th>{'Số CP'}</th>
                  <th>{'Giá vốn'}</th>
                  <th>{'Giá hiện tại'}</th>
                  <th>{'% bán'}</th>
                  <th>{'% cover'}</th>
                  <th>{'Biến động riêng %'}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {holdings.map((holding) => (
                  <tr key={holding.id}>
                    <td><MiniInput type="text" value={holding.ticker} label={'Mã cổ phiếu'} onChange={(value) => updateHolding(holding.id, 'ticker', value)} /></td>
                    {(['shares', 'cost', 'price', 'sellPct', 'coverPct', 'movePct'] as const).map((field) => (
                      <td key={field}>
                        <MiniInput
                          value={holding[field] ?? ''}
                          label={HOLDING_FIELD_LABELS[field]}
                          onChange={(value) => updateHolding(holding.id, field, value)}
                        />
                      </td>
                    ))}
                    <td><Button variant="danger" size="sm" onClick={() => removeHolding(holding.id)}>{'Xóa'}</Button></td>
                  </tr>
                ))}
                {holdings.length === 0 ? (
                  <tr><td colSpan={8}>{'Chưa có mã. Thêm một dòng để bắt đầu.'}</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>
          {holdings.length > 0 ? (
            <>
              <h3 className="tool-subhead">{'Kết quả từng mã và tổng'}</h3>
              <div className="tool-table-wrap">
                <table className="tool-table">
                  <thead><tr><th>{'Mã'}</th><th>{'Giá trị vị thế'}</th><th>{'Bán'}</th><th>{'Biến động'}</th><th>{'Giữ'}</th><th>{'Hạ'}</th><th>{'Cover'}</th><th>{'Hạ - giữ'}</th><th>{'Cover - giữ'}</th></tr></thead>
                  <tbody>
                    {portfolioResults.rows.map(({ holding, move, sold, outcome }) => (
                      <tr key={holding.id}>
                        <td>{holding.ticker || '—'}</td>
                        <td>{formatMoney(holding.shares * holding.price, locale)}</td>
                        <td>{formatNumber(sold, locale)}</td>
                        <td>{move > 0 ? '+' : ''}{(move * 100).toFixed(1)}%</td>
                        {[outcome.dHold, outcome.dNo, outcome.dCov, outcome.vsNo, outcome.vsCov].map((value, index) => (
                          <td key={index}><span className={`tool-delta ${value > 0 ? 'is-up' : value < 0 ? 'is-down' : ''}`}>{signedDelta(value, locale)}</span></td>
                        ))}
                      </tr>
                    ))}
                    <tr className="tot">
                      <td>{'Tổng'}</td>
                      <td>{formatMoney(portfolioResults.totals.value, locale)}</td>
                      <td colSpan={2} />
                      {[
                        portfolioResults.totals.dHold,
                        portfolioResults.totals.dNo,
                        portfolioResults.totals.dCov,
                        portfolioResults.totals.vsNo,
                        portfolioResults.totals.vsCov,
                      ].map((value, index) => <td key={index}><span className={`tool-delta ${value > 0 ? 'is-up' : value < 0 ? 'is-down' : ''}`}>{signedDelta(value, locale)}</span></td>)}
                    </tr>
                  </tbody>
                </table>
              </div>
              <h3 className="tool-subhead">{'Cú sốc chung lên toàn danh mục'}</h3>
              <div className="tool-table-wrap">
                <table className="tool-table">
                  <thead><tr><th>{'Kết quả'}</th>{portfolioResults.shocks.map((row) => <th key={row.move}>{row.move > 0 ? '+' : ''}{row.move}%</th>)}</tr></thead>
                  <tbody>
                    {([
                      ['dHold', 'Giữ nguyên'],
                      ['dNo', 'Hạ chưa cover'],
                      ['dCov', 'Hạ + cover'],
                      ['vsNo', 'Hạ - giữ'],
                      ['vsCov', 'Cover - giữ'],
                    ] as const).map(([field, label]) => (
                      <tr key={field}><td>{label}</td>{portfolioResults.shocks.map((row) => <td key={row.move}><span className={`tool-delta ${row[field] > 0 ? 'is-up' : row[field] < 0 ? 'is-down' : ''}`}>{signedDelta(row[field], locale)}</span></td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {config.NAV > 0 && portfolioResults.totals.value > config.NAV ? (
                <p className="tool-note is-down">
                  {'Tổng giá trị các mã vượt tổng danh mục ở mục 1; hãy kiểm tra lại số liệu.'}
                </p>
              ) : null}
            </>
          ) : null}
        </Card>
      </section>

      <section id="pre-earnings-journal" className="tool-extra-section">
        <Card
          title={'I. Nhật ký kết quả thực tế'}
          subtitle={'Ghi lại kết quả sau BCTC để xem chiến lược có hiệu quả qua nhiều lần hay không.'}
          actions={
            <div className="tool-extra-actions">
              <Button variant="soft" size="sm" onClick={exportJournalCsv}>{'Xuất CSV'}</Button>
            </div>
          }
        >
          <div className="tool-extra-toolbar tool-journal-toolbar">
            <MiniInput
              id="pre-earnings-journal-ticker"
              type="text"
              value={ticker}
              label={'Mã cổ phiếu'}
              placeholder={'VD: FPT'}
              onChange={setTicker}
            />
            <MiniInput
              id="pre-earnings-journal-date"
              type="date"
              value={journalDate}
              label={'Ngày ghi nhận'}
              onChange={setJournalDate}
            />
            <MiniInput
              id="pre-earnings-journal-note"
              type="text"
              value={journalNote}
              label={'Ghi chú'}
              placeholder={'VD: phản ứng sau BCTC'}
              onChange={setJournalNote}
            />
            <Button onClick={addJournalEntry}>{'Ghi kết quả hiện tại'}</Button>
          </div>
          {logStats ? (
            <div className="tool-tiles">
              <div className="tool-tile"><div className="k">{'Số lần ghi'}</div><div className="v">{logStats.count}</div></div>
              <div className="tool-tile"><div className="k">{'Hạ chưa cover có lợi'}</div><div className="v">{Math.round((logStats.trimWins / logStats.count) * 100)}%</div><div className="s">{logStats.trimWins}/{logStats.count}</div></div>
              <div className="tool-tile"><div className="k">{'Hạ + cover có lợi'}</div><div className="v">{Math.round((logStats.coverWins / logStats.count) * 100)}%</div><div className="s">{logStats.coverWins}/{logStats.count}</div></div>
              <div className="tool-tile"><div className="k">{'Tổng chênh lệch chưa cover'}</div><div className={`v ${logStats.trimTotal > 0 ? 'good' : logStats.trimTotal < 0 ? 'bad' : ''}`}>{signedDelta(logStats.trimTotal, locale)}</div></div>
              <div className="tool-tile"><div className="k">{'Tổng chênh lệch có cover'}</div><div className={`v ${logStats.coverTotal > 0 ? 'good' : logStats.coverTotal < 0 ? 'bad' : ''}`}>{signedDelta(logStats.coverTotal, locale)}</div></div>
              {logStats.expectedAverage !== null ? (
                <div className="tool-tile"><div className="k">{'EV trung bình / thực tế'}</div><div className="v">{signedDelta(logStats.expectedAverage, locale)}</div><div className="s">{signedDelta(logStats.actualAverage ?? 0, locale)} · {logStats.expectedCount} {'lần'}</div></div>
              ) : null}
            </div>
          ) : null}
          <div className="tool-table-wrap">
            <table className="tool-table">
              <thead><tr><th>{'Ngày'}</th><th>{'Mã'}</th><th>{'Bán / cover'}</th><th>{'Giá bán'}</th><th>{'Giá sau BCTC'}</th><th>{'Giá cover'}</th><th>{'Hạ - giữ'}</th><th>{'Cover - giữ'}</th><th>EV</th><th>{'Ghi chú'}</th><th /></tr></thead>
              <tbody>
                {journal.map((entry) => (
                  <tr key={entry.id}>
                    <td>{entry.date}</td><td>{entry.ticker}</td>
                    <td>{formatNumber(entry.sold, locale)} / {formatNumber(entry.coverQty, locale)}</td>
                    <td>{formatMoney(entry.sellPrice, locale)}</td>
                    <td>{formatMoney(entry.postPrice, locale)} ({entry.movePct > 0 ? '+' : ''}{entry.movePct.toFixed(1)}%)</td>
                    <td>{entry.coverQty > 0 ? formatMoney(entry.coverPrice, locale) : '—'}</td>
                    <td><span className={`tool-delta ${entry.trimDelta > 0 ? 'is-up' : entry.trimDelta < 0 ? 'is-down' : ''}`}>{signedDelta(entry.trimDelta, locale)}</span></td>
                    <td><span className={`tool-delta ${entry.coverDelta > 0 ? 'is-up' : entry.coverDelta < 0 ? 'is-down' : ''}`}>{signedDelta(entry.coverDelta, locale)}</span></td>
                    <td>{entry.expectedDelta === null ? '—' : signedDelta(entry.expectedDelta, locale)}</td>
                    <td className="tool-extra-note">{entry.note}</td>
                    <td><Button variant="danger" size="sm" onClick={() => removeJournalEntry(entry.id)}>{'Xóa'}</Button></td>
                  </tr>
                ))}
                {journal.length === 0 ? <tr><td colSpan={11}>{'Chưa có ghi chép. Nhập giá thực tế sau BCTC rồi ghi kết quả hiện tại.'}</td></tr> : null}
              </tbody>
            </table>
          </div>
        </Card>
      </section>

      <section id="pre-earnings-guide" className="tool-extra-section">
        <Card title={'J. Cách đọc và lưu ý'}>
          <ul className="tool-read">
            <li>{'Giá giảm sau BCTC: bán trước có thể giữ lại tiền mặt và giảm phần tài sản chịu ảnh hưởng bởi giá cổ phiếu.'}</li>
            <li>{'Giá tăng sau BCTC: phần đã bán bỏ lỡ một phần mức tăng; mua lại ở giá cao hơn làm giảm lợi ích của vòng bán-cover.'}</li>
            <li>{'Cover là mua lại cổ phiếu đã bán. Cover một phần giữ lại tiền mặt nhưng giảm mức tham gia nếu giá tiếp tục tăng.'}</li>
            <li>{'EV phụ thuộc vào xác suất và biến động do bạn nhập. Mức hạ gợi ý là mô hình tham khảo, không phải dự báo hay khuyến nghị đầu tư.'}</li>
            <li>{'Mô hình giả định có thể khớp lệnh như nhập liệu; không xét thanh khoản, trượt giá, bước giá hay cổ tức. T+ chỉ dùng để cảnh báo rủi ro.'}</li>
            <li>{'Số liệu được lưu trong trình duyệt này. Hãy sao lưu JSON để giữ kế hoạch, danh mục và nhật ký khi đổi thiết bị hoặc trình duyệt.'}</li>
          </ul>
          <div className="tool-extra-toolbar">
            <Button variant="soft" onClick={exportBackup}>{'Sao lưu toàn bộ (JSON)'}</Button>
            <Button variant="soft" onClick={() => fileInput.current?.click()}>{'Khôi phục từ JSON'}</Button>
          </div>
        </Card>
      </section>
    </>
  )
}
