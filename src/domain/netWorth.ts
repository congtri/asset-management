import {
  ASSET_GROUPS,
  type Activity,
  type ActivityType,
  type Asset,
  type AssetGroup,
  type Snapshot,
  type SnapshotOrigin,
} from './types'

export const ACTIVITY_META: Record<ActivityType, { label: string; sign: 1 | -1 | 0 }> = {
  income: { label: 'Income', sign: 1 },
  expense: { label: 'Expense', sign: -1 },
  interestPaid: { label: 'Interest paid', sign: -1 },
  dividend: { label: 'Dividends', sign: 1 },
  interestReceived: { label: 'Interest received', sign: 1 },
  principalRepaid: { label: 'Principal repaid', sign: 0 },
}

export function emptyGroups(): Record<AssetGroup, number> {
  return Object.fromEntries(ASSET_GROUPS.map((group) => [group, 0])) as Record<
    AssetGroup,
    number
  >
}

export interface Totals {
  total: number
  groups: Record<AssetGroup, number>
}

export function totalsOf(assets: Asset[]): Totals {
  const groups = emptyGroups()
  for (const asset of assets) {
    if (asset.archived) continue
    groups[asset.group] += Math.round(asset.value)
  }
  const total = ASSET_GROUPS.reduce((sum, group) => sum + groups[group], 0)
  return { total, groups }
}

export interface AllocationSlice {
  group: AssetGroup
  value: number
  share: number
}

/**
 * Allocation shares are always computed against the period's own total,
 * never against the current net worth.
 */
export function allocationOf(totals: Totals): AllocationSlice[] {
  return ASSET_GROUPS.map((group) => ({
    group,
    value: totals.groups[group],
    share: totals.total > 0 ? Math.max(0, totals.groups[group]) / totals.total : 0,
  }))
}

export interface Flows {
  income: number
  expenses: number
  interestPaid: number
  passiveIncome: number
  principalRepaid: number
}

export function flowsBetween(activities: Activity[], start: string, end: string): Flows {
  const flows: Flows = {
    income: 0,
    expenses: 0,
    interestPaid: 0,
    passiveIncome: 0,
    principalRepaid: 0,
  }
  for (const activity of activities) {
    if (activity.date < start || activity.date > end) continue
    switch (activity.type) {
      case 'income':
        flows.income += activity.amount
        break
      case 'expense':
        flows.expenses += activity.amount
        break
      case 'interestPaid':
        flows.interestPaid += activity.amount
        break
      case 'dividend':
      case 'interestReceived':
        flows.passiveIncome += activity.amount
        break
      case 'principalRepaid':
        flows.principalRepaid += activity.amount
        break
    }
  }
  return flows
}

export interface Bridge extends Flows {
  savings: number
  change: number | null
  valuationAndOther: number | null
}

/**
 * Net-worth bridge for one period:
 *   savings = income - expenses - interest paid
 *   change  = current total - previous total
 *   valuation and other = change - savings - dividends/interest
 * Principal repaid is a memo item: it moves debt principal, not net worth.
 */
export function buildBridge(
  previousTotal: number | null,
  currentTotal: number,
  flows: Flows,
): Bridge {
  const savings = flows.income - flows.expenses - flows.interestPaid
  const change = previousTotal === null ? null : currentTotal - previousTotal
  const valuationAndOther = change === null ? null : change - savings - flows.passiveIncome
  return { ...flows, savings, change, valuationAndOther }
}

export function buildSnapshot(
  assets: Asset[],
  period: string,
  origin: SnapshotOrigin,
  options: { note?: string; now?: Date; id?: string } = {},
): Snapshot {
  const { total, groups } = totalsOf(assets)
  return {
    id: options.id ?? crypto.randomUUID(),
    period,
    groups,
    total,
    origin,
    ...(options.note ? { note: options.note } : {}),
    createdAt: (options.now ?? new Date()).toISOString(),
  }
}

export function snapshotTotal(snapshot: Snapshot): number {
  return ASSET_GROUPS.reduce((sum, group) => sum + (snapshot.groups[group] ?? 0), 0)
}

export function sortSnapshots(snapshots: Snapshot[]): Snapshot[] {
  return [...snapshots].sort((a, b) => a.period.localeCompare(b.period))
}

export function previousSnapshot(
  snapshots: Snapshot[],
  period: string,
): Snapshot | undefined {
  return sortSnapshots(snapshots)
    .filter((snapshot) => snapshot.period < period)
    .at(-1)
}

export function latestSnapshot(snapshots: Snapshot[]): Snapshot | undefined {
  return sortSnapshots(snapshots).at(-1)
}

export function changeBetween(
  previous: number | null,
  current: number,
): { amount: number; fraction: number | null } {
  if (previous === null) return { amount: 0, fraction: null }
  const amount = current - previous
  return { amount, fraction: previous === 0 ? null : amount / previous }
}

export function activitySignedAmount(activity: Activity): number {
  return activity.amount * ACTIVITY_META[activity.type].sign
}
