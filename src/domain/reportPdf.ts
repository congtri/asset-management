import {
  allocationOf,
  buildBridge,
  buildNetWorthChanges,
  flowsBetween,
  incomeExpenseSummaryOf,
  previousSnapshot,
  snapshotAssetsTotal,
  snapshotFlowRange,
  snapshotTotal,
  sortSnapshots,
  totalLiabilitiesOf,
  totalsOf,
  type AllocationSlice,
  type Bridge,
  type Flows,
  type IncomeExpenseSummary,
  type NetWorthChanges,
} from './netWorth'
import { roundVnd } from './money'
import {
  currentPeriod,
  isValidPeriod,
  periodStart,
  todayIso,
} from './periods'
import { gainLossOf, type GainLoss } from './performance'
import {
  ASSET_GROUPS,
  type Activity,
  type Asset,
  type AssetGroup,
  type Liability,
  type Snapshot,
} from './types'

export type ReportScope = 'full' | 'quarter'

export interface HoldingLine {
  name: string
  group: AssetGroup
  value: number
  quantity?: number
  unit?: string
  symbol?: string
  buyPrice?: number
  unitPrice?: number
  gain: GainLoss | null
}

export interface HistoryLine {
  period: string
  total: number
  origin: Snapshot['origin']
  change: number | null
}

export interface ReportModel {
  scope: ReportScope
  /** Quarter key for the quarter scope. */
  period: string | null
  /** True when the totals come from a saved snapshot instead of live assets. */
  fromSnapshot: boolean
  netWorth: number
  liabilities: number
  allocation: AllocationSlice[]
  holdings: HoldingLine[]
  /** Quarter scope only: the net-worth bridge for the period. */
  bridge: Bridge | null
  /** Activity totals for the quarter, or for all time in the full scope. */
  flows: Flows
  incomeExpense: IncomeExpenseSummary
  netWorthChanges: NetWorthChanges | null
  showSurplusInNetWorthChange: boolean
  /** Full scope only: every saved snapshot with change vs the previous one. */
  history: HistoryLine[]
  generatedAt: string
}

const ALL_TIME_START = '0000-01-01'
const ALL_TIME_END = '9999-12-31'

function holdingsOf(assets: Asset[]): HoldingLine[] {
  return assets
    .filter((asset) => !asset.archived)
    .map((asset) => {
      const sellValue =
        asset.priceKind === 'gold' &&
        asset.shopBuyPrice !== undefined &&
        asset.quantity !== undefined
          ? roundVnd(asset.quantity * asset.shopBuyPrice)
          : undefined
      return {
        name: asset.name,
        group: asset.group,
        value: Math.round(asset.value),
        quantity: asset.quantity,
        unit: asset.unit,
        symbol: asset.symbol,
        buyPrice: asset.buyPrice,
        unitPrice:
          asset.priceKind === 'gold' && asset.shopBuyPrice !== undefined
            ? asset.shopBuyPrice
            : asset.unitPrice,
        gain: gainLossOf(asset, sellValue),
      }
    })
    .sort(
      (a, b) =>
        ASSET_GROUPS.indexOf(a.group) - ASSET_GROUPS.indexOf(b.group) || b.value - a.value,
    )
}

export function buildReportModel(input: {
  scope: ReportScope
  assets: Asset[]
  liabilities?: Liability[]
  activities: Activity[]
  snapshots: Snapshot[]
  showSurplusInNetWorthChange?: boolean
  now?: Date
}): ReportModel {
  const now = input.now ?? new Date()
  const generatedAt = now.toISOString()
  const includeSurplus = input.showSurplusInNetWorthChange !== false
  const liveAssets = totalsOf(input.assets)
  const liveLiabilities = totalLiabilitiesOf(input.liabilities ?? [])
  const liveNetWorth = liveAssets.total - liveLiabilities
  const holdings = holdingsOf(input.assets)

  if (input.scope === 'quarter') {
    const period = currentPeriod(now)
    const today = todayIso(now)
    const quarterStart = periodStart(period)
    const saved =
      input.snapshots.find((snapshot) => snapshot.period === period) ??
      sortSnapshots(input.snapshots)
        .filter(
          (snapshot) =>
            !isValidPeriod(snapshot.period) &&
            snapshot.period >= quarterStart &&
            snapshot.period <= today,
        )
        .at(-1)
    const netWorth = saved ? snapshotTotal(saved) : liveNetWorth
    const assetTotal = saved ? snapshotAssetsTotal(saved) : liveAssets.total
    const liabilities = saved ? (saved.liabilities ?? 0) : liveLiabilities
    const groups = saved ? saved.groups : liveAssets.groups
    const previous = saved
      ? previousSnapshot(input.snapshots, saved.period)
      : previousSnapshot(input.snapshots, quarterStart)
    const range = saved
      ? snapshotFlowRange(saved, previous)
      : { start: quarterStart, end: today }
    const flows = flowsBetween(input.activities, range.start, range.end)
    const incomeExpense = incomeExpenseSummaryOf(flows)
    return {
      scope: 'quarter',
      period,
      fromSnapshot: Boolean(saved),
      netWorth,
      liabilities,
      allocation: allocationOf({ total: assetTotal, groups }),
      holdings,
      bridge: buildBridge(previous ? snapshotTotal(previous) : null, netWorth, flows),
      flows,
      incomeExpense,
      netWorthChanges: buildNetWorthChanges({
        beginningNetWorth: previous ? snapshotTotal(previous) : null,
        endingNetWorth: netWorth,
        beginningGroups: previous ? previous.groups : null,
        endingGroups: groups,
        incomeExpense,
        includeSurplus,
      }),
      showSurplusInNetWorthChange: includeSurplus,
      history: [],
      generatedAt,
    }
  }

  const sorted = sortSnapshots(input.snapshots)
  const history = sorted.map((snapshot, index) => {
    const before = index > 0 ? sorted[index - 1] : undefined
    const total = snapshotTotal(snapshot)
    return {
      period: snapshot.period,
      total,
      origin: snapshot.origin,
      change: before ? total - snapshotTotal(before) : null,
    }
  })

  const flows = flowsBetween(input.activities, ALL_TIME_START, ALL_TIME_END)
  return {
    scope: 'full',
    period: null,
    fromSnapshot: false,
    netWorth: liveNetWorth,
    liabilities: liveLiabilities,
    allocation: allocationOf(liveAssets),
    holdings,
    bridge: null,
    flows,
    incomeExpense: incomeExpenseSummaryOf(flows),
    netWorthChanges: null,
    showSurplusInNetWorthChange: includeSurplus,
    history,
    generatedAt,
  }
}

export function reportFileName(model: ReportModel): string {
  if (model.scope === 'quarter' && model.period) {
    return `asset-report-${model.period}.pdf`
  }
  return `asset-report-full-${model.generatedAt.slice(0, 10)}.pdf`
}
