import { describe, expect, it } from 'vitest'
import {
  ACTIVITY_META,
  activitySignedAmount,
  allocationOf,
  balanceSheetOf,
  buildBridge,
  buildSnapshot,
  changeBetween,
  emptyGroups,
  flowsBetween,
  latestSnapshot,
  latestSnapshotAtOrBefore,
  previousSnapshot,
  snapshotTotal,
  snapshotFlowRange,
  snapshotAssetsTotal,
  snapshotComparisons,
  sortSnapshots,
  totalsOf,
  yearAgoSnapshot,
} from '../src/domain/netWorth'
import type { Activity, Asset, Liability, Snapshot } from '../src/domain/types'

const asset = (overrides: Partial<Asset> = {}): Asset => ({
  id: crypto.randomUUID(),
  name: 'Asset',
  group: 'cash',
  value: 0,
  archived: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const activity = (overrides: Partial<Activity> = {}): Activity => ({
  id: crypto.randomUUID(),
  date: '2026-01-15',
  type: 'income',
  amount: 0,
  createdAt: '2026-01-15T00:00:00.000Z',
  ...overrides,
})

const liability = (overrides: Partial<Liability> = {}): Liability => ({
  id: crypto.randomUUID(),
  name: 'Loan',
  term: 'shortTerm',
  amount: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const snapshot = (period: string, total: number): Snapshot => ({
  id: period,
  period,
  groups: { ...emptyGroups(), cash: total },
  total,
  origin: 'manual',
  createdAt: '2026-01-01T00:00:00.000Z',
})

describe('totalsOf', () => {
  it('sums active assets', () => {
    const totals = totalsOf([
      asset({ group: 'cash', value: 1_000 }),
      asset({ group: 'cash', value: 500 }),
      asset({ group: 'gold', value: 2_000 }),
    ])
    expect(totals.total).toBe(3_500)
    expect(totals.groups.cash).toBe(1_500)
    expect(totals.groups.gold).toBe(2_000)
  })

  it('excludes archived assets', () => {
    const totals = totalsOf([
      asset({ value: 1_000 }),
      asset({ value: 9_000, archived: true }),
    ])
    expect(totals.total).toBe(1_000)
  })

  it('rounds fractional values', () => {
    expect(totalsOf([asset({ value: 10.6 })]).total).toBe(11)
  })
})

describe('allocationOf', () => {
  it('computes shares against the supplied total', () => {
    const slices = allocationOf({
      total: 1_000,
      groups: { ...emptyGroups(), cash: 250, savings: 750 },
    })
    const cash = slices.find((slice) => slice.group === 'cash')
    const savings = slices.find((slice) => slice.group === 'savings')
    expect(cash?.share).toBe(0.25)
    expect(savings?.share).toBe(0.75)
  })

  describe('balanceSheetOf', () => {
    it('subtracts liabilities from active assets while keeping asset allocation separate', () => {
      const balanceSheet = balanceSheetOf(
        [asset({ value: 1_000 }), asset({ group: 'gold', value: 2_000, archived: true })],
        [liability({ amount: 1_400 }), liability({ amount: 200, term: 'longTerm' })],
      )
      expect(balanceSheet).toEqual({
        assets: { total: 1_000, groups: { ...emptyGroups(), cash: 1_000 } },
        liabilities: 1_600,
        netWorth: -600,
      })
    })
  })

  it('returns zero shares when the total is zero', () => {
    const slices = allocationOf({ total: 0, groups: emptyGroups() })
    expect(slices.every((slice) => slice.share === 0)).toBe(true)
  })

  it('uses the period total, not the current net worth', () => {
    const slices = allocationOf({
      total: 2_000,
      groups: { ...emptyGroups(), gold: 1_000 },
    })
    expect(slices.find((slice) => slice.group === 'gold')?.share).toBe(0.5)
  })
})

describe('flowsBetween', () => {
  it('includes both period boundaries', () => {
    const flows = flowsBetween(
      [
        activity({ date: '2026-01-01', amount: 100 }),
        activity({ date: '2026-03-31', amount: 200 }),
      ],
      '2026-01-01',
      '2026-03-31',
    )
    expect(flows.income).toBe(300)
  })

  it('ignores activity outside the period', () => {
    const flows = flowsBetween(
      [
        activity({ date: '2025-12-31', amount: 500 }),
        activity({ date: '2026-01-10', amount: 100 }),
        activity({ date: '2026-04-01', amount: 700 }),
      ],
      '2026-01-01',
      '2026-03-31',
    )
    expect(flows.income).toBe(100)
  })

  it('sums every activity type', () => {
    const flows = flowsBetween(
      [
        activity({ type: 'income', amount: 100 }),
        activity({ type: 'expense', amount: 40 }),
        activity({ type: 'interestPaid', amount: 10 }),
        activity({ type: 'dividend', amount: 5 }),
        activity({ type: 'interestReceived', amount: 2 }),
        activity({ type: 'principalRepaid', amount: 7 }),
      ],
      '2026-01-01',
      '2026-03-31',
    )
    expect(flows).toEqual({
      income: 100,
      expenses: 40,
      interestPaid: 10,
      passiveIncome: 7,
      principalRepaid: 7,
    })
  })
})

describe('buildBridge', () => {
  const flows = {
    income: 100,
    expenses: 40,
    interestPaid: 10,
    passiveIncome: 5,
    principalRepaid: 20,
  }

  it('computes savings from income, expenses and interest', () => {
    const bridge = buildBridge(1_000, 1_050, flows)
    expect(bridge.savings).toBe(50)
  })

  it('computes change from the previous total', () => {
    expect(buildBridge(1_000, 1_055, flows).change).toBe(55)
  })

  it('derives valuation and other as the residual', () => {
    const bridge = buildBridge(1_000, 1_055, flows)
    expect(bridge.valuationAndOther).toBe(0)
  })

  it('handles valuation gains', () => {
    const bridge = buildBridge(1_000, 1_200, flows)
    expect(bridge.valuationAndOther).toBe(145)
  })

  it('returns null change for the first period', () => {
    const bridge = buildBridge(null, 1_000, flows)
    expect(bridge.change).toBeNull()
    expect(bridge.valuationAndOther).toBeNull()
  })

  it('allows negative savings', () => {
    const bridge = buildBridge(1_000, 900, { ...flows, expenses: 200 })
    expect(bridge.savings).toBe(-110)
  })

  it('keeps principal repaid out of the bridge equation', () => {
    const withPrincipal = buildBridge(1_000, 1_050, { ...flows, principalRepaid: 999 })
    const withoutPrincipal = buildBridge(1_000, 1_050, { ...flows, principalRepaid: 0 })
    expect(withPrincipal.valuationAndOther).toBe(withoutPrincipal.valuationAndOther)
  })
})

describe('snapshots', () => {
  it('builds a snapshot from live assets', () => {
    const built = buildSnapshot(
      [asset({ group: 'cash', value: 1_000 }), asset({ group: 'gold', value: 2_000 })],
      '2026-Q1',
      'captured',
      { now: new Date('2026-03-31T12:00:00.000Z'), id: 'snap-1' },
    )
    expect(built.id).toBe('snap-1')
    expect(built.total).toBe(3_000)
    expect(built.groups.gold).toBe(2_000)
    expect(built.origin).toBe('captured')
  })

  it('stores liabilities separately and subtracts them from snapshot net worth', () => {
    const built = buildSnapshot(
      [asset({ group: 'cash', value: 1_000 })],
      '2026-Q1',
      'captured',
      { liabilities: 300, id: 'with-debt' },
    )
    expect(built.total).toBe(700)
    expect(built.liabilities).toBe(300)
    expect(snapshotAssetsTotal(built)).toBe(1_000)
    expect(snapshotTotal(built)).toBe(700)
  })

  it('sums groups even if the stored total disagrees', () => {
    const stored = { ...snapshot('2026-Q1', 999), groups: { ...emptyGroups(), cash: 10, gold: 15 } }
    expect(snapshotTotal(stored)).toBe(25)
  })

  it('sorts snapshots by period', () => {
    expect(
      sortSnapshots([snapshot('2026-Q3', 3), snapshot('2025-Q4', 1), snapshot('2026-Q1', 2)]).map(
        (item) => item.period,
      ),
    ).toEqual(['2025-Q4', '2026-Q1', '2026-Q3'])
  })

  it('finds the previous snapshot', () => {
    const list = [snapshot('2026-Q1', 1), snapshot('2026-Q3', 3)]
    expect(previousSnapshot(list, '2026-Q3')?.period).toBe('2026-Q1')
  })

  it('sorts dated snapshots with legacy quarter snapshots chronologically', () => {
    const dated = snapshot('2026-02-15', 2)
    const quarter = snapshot('2026-Q1', 3)
    const later = snapshot('2026-04-01', 4)
    expect(sortSnapshots([later, quarter, dated]).map((item) => item.period)).toEqual([
      '2026-02-15',
      '2026-Q1',
      '2026-04-01',
    ])
    expect(previousSnapshot([quarter, dated], '2026-04-01')?.period).toBe('2026-Q1')
  })

  it('finds the latest snapshot on or before a date', () => {
    const snapshots = [
      snapshot('2026-Q1', 1),
      snapshot('2026-04-20', 2),
      snapshot('2026-Q2', 3),
    ]
    expect(latestSnapshotAtOrBefore(snapshots, '2026-04-30')?.period).toBe('2026-04-20')
  })

  it('starts dated snapshot flows after the previous snapshot date', () => {
    expect(
      snapshotFlowRange(
        snapshot('2026-04-15', 2),
        snapshot('2026-03-31', 1),
      ),
    ).toEqual({ start: '2026-04-01', end: '2026-04-15' })
  })

  it('returns undefined when there is no previous snapshot', () => {
    expect(previousSnapshot([snapshot('2026-Q1', 1)], '2026-Q1')).toBeUndefined()
  })

  it('finds the latest snapshot', () => {
    expect(latestSnapshot([snapshot('2026-Q1', 1), snapshot('2026-Q4', 4)])?.period).toBe(
      '2026-Q4',
    )
  })
})

describe('yearAgoSnapshot and snapshotComparisons', () => {
  const withGroups = (period: string, groups: Partial<Snapshot['groups']>): Snapshot => ({
    ...snapshot(period, 0),
    groups: { ...emptyGroups(), ...groups },
  })

  it('matches the same quarter one year earlier', () => {
    const snapshots = [
      withGroups('2025-Q1', { cash: 100, stocks: 50 }),
      withGroups('2026-Q1', { cash: 250, stocks: 150 }),
    ]
    expect(yearAgoSnapshot(snapshots, '2026-Q1')?.period).toBe('2025-Q1')
  })

  it('finds a dated snapshot close to the same day one year earlier', () => {
    const snapshots = [
      snapshot('2024-06-15', 1),
      snapshot('2025-06-20', 2),
    ]
    expect(yearAgoSnapshot(snapshots, '2025-06-20')?.period).toBe('2024-06-15')
    expect(yearAgoSnapshot([snapshot('2024-01-01', 1)], '2025-06-20')).toBeUndefined()
  })

  it('computes QoQ and YoY percentage changes per asset group', () => {
    const snapshots = [
      withGroups('2025-Q1', { cash: 100, stocks: 50 }),
      withGroups('2025-Q4', { cash: 200, stocks: 100 }),
      withGroups('2026-Q1', { cash: 250, stocks: 150 }),
    ]
    const comparisons = snapshotComparisons(snapshots, snapshots[2])
    expect(comparisons.cash).toEqual({ qoq: 0.25, yoy: 1.5 })
    expect(comparisons.stocks).toEqual({ qoq: 0.5, yoy: 2 })
    expect(comparisons.gold).toEqual({ qoq: null, yoy: null })
  })

  it('returns null changes when the comparison base is missing or zero', () => {
    const current = withGroups('2026-Q1', { cash: 100 })
    expect(snapshotComparisons([current], current).cash).toEqual({ qoq: null, yoy: null })
    const zeroBase = withGroups('2025-Q4', { cash: 0 })
    expect(snapshotComparisons([zeroBase, current], current).cash.qoq).toBeNull()
  })
})

describe('changeBetween', () => {
  it('returns zero with no previous value', () => {
    expect(changeBetween(null, 100)).toEqual({ amount: 0, fraction: null })
  })

  it('computes amount and fraction', () => {
    expect(changeBetween(1_000, 1_250)).toEqual({ amount: 250, fraction: 0.25 })
  })

  it('returns a null fraction when the previous value is zero', () => {
    expect(changeBetween(0, 500)).toEqual({ amount: 500, fraction: null })
  })
})

describe('activity helpers', () => {
  it('signs income and expenses', () => {
    expect(activitySignedAmount(activity({ type: 'income', amount: 10 }))).toBe(10)
    expect(activitySignedAmount(activity({ type: 'expense', amount: 10 }))).toBe(-10)
  })

  it('keeps principal repaid unsigned', () => {
    expect(ACTIVITY_META.principalRepaid.sign).toBe(0)
    expect(activitySignedAmount(activity({ type: 'principalRepaid', amount: 10 }))).toBe(0)
  })
})
