import {
  allocationOf,
  buildBridge,
  flowsBetween,
  previousSnapshot,
  snapshotTotal,
  sortSnapshots,
  totalsOf,
  type AllocationSlice,
  type Bridge,
  type Flows,
} from './netWorth'
import { roundVnd } from './money'
import { currentPeriod, periodEnd, periodStart } from './periods'
import { gainLossOf, type GainLoss } from './performance'
import { ASSET_GROUPS, type Activity, type Asset, type AssetGroup, type Snapshot } from './types'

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
  allocation: AllocationSlice[]
  holdings: HoldingLine[]
  /** Quarter scope only: the net-worth bridge for the period. */
  bridge: Bridge | null
  /** Activity totals for the quarter, or for all time in the full scope. */
  flows: Flows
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
  activities: Activity[]
  snapshots: Snapshot[]
  now?: Date
}): ReportModel {
  const now = input.now ?? new Date()
  const generatedAt = now.toISOString()
  const live = totalsOf(input.assets)
  const holdings = holdingsOf(input.assets)

  if (input.scope === 'quarter') {
    const period = currentPeriod(now)
    const saved = input.snapshots.find((snapshot) => snapshot.period === period)
    const totals = saved
      ? { total: snapshotTotal(saved), groups: saved.groups }
      : live
    const previous = previousSnapshot(input.snapshots, period)
    const flows = flowsBetween(input.activities, periodStart(period), periodEnd(period))
    return {
      scope: 'quarter',
      period,
      fromSnapshot: Boolean(saved),
      netWorth: totals.total,
      allocation: allocationOf(totals),
      holdings,
      bridge: buildBridge(previous ? snapshotTotal(previous) : null, totals.total, flows),
      flows,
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

  return {
    scope: 'full',
    period: null,
    fromSnapshot: false,
    netWorth: live.total,
    allocation: allocationOf(live),
    holdings,
    bridge: null,
    flows: flowsBetween(input.activities, ALL_TIME_START, ALL_TIME_END),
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
