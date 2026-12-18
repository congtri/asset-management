import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { AssetLedgerDB, ensureSettings, updateSettings } from '../src/db/db'
import {
  buildNetWorthChanges,
  emptyGroups,
  incomeExpenseSummaryOf,
} from '../src/domain/netWorth'

const databases: AssetLedgerDB[] = []

function makeDatabase(): AssetLedgerDB {
  const database = new AssetLedgerDB(`settings-test-${crypto.randomUUID()}`)
  databases.push(database)
  return database
}

const summary = { totalIncome: 30, totalExpenses: 10, netCashFlow: 20 }
const beginningGroups = { ...emptyGroups(), cash: 100, stocks: 50 }
const endingGroups = { ...emptyGroups(), cash: 120, stocks: 50 }

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.delete()))
})

describe('incomeExpenseSummaryOf', () => {
  it('aggregates all income and expense activity types without principal repaid', () => {
    expect(
      incomeExpenseSummaryOf({
        income: 100,
        expenses: 40,
        interestPaid: 5,
        passiveIncome: 7,
        principalRepaid: 99,
      }),
    ).toEqual({ totalIncome: 107, totalExpenses: 45, netCashFlow: 62 })
  })
})

describe('buildNetWorthChanges', () => {
  it('includes the surplus when enabled', () => {
    expect(
      buildNetWorthChanges({
        beginningNetWorth: 150,
        endingNetWorth: 170,
        beginningGroups,
        endingGroups,
        incomeExpense: summary,
        includeSurplus: true,
      }),
    ).toEqual({
      beginningNetWorth: 150,
      incomeExpenseSurplus: 20,
      investmentValueChange: 0,
      otherAssetChanges: 0,
      totalChange: 20,
      endingNetWorth: 170,
    })
  })

  it('excludes the surplus and keeps ending net worth when disabled', () => {
    const changes = buildNetWorthChanges({
      beginningNetWorth: 150,
      endingNetWorth: 170,
      beginningGroups,
      endingGroups,
      incomeExpense: summary,
      includeSurplus: false,
    })
    expect(changes.incomeExpenseSurplus).toBeNull()
    expect(changes.otherAssetChanges).toBe(20)
    expect(changes.totalChange).toBe(20)
    expect(changes.endingNetWorth).toBe(170)
    expect(
      (changes.incomeExpenseSurplus ?? 0) +
        (changes.investmentValueChange ?? 0) +
        (changes.otherAssetChanges ?? 0),
    ).toBe(changes.totalChange)
  })

  it('separates investment changes from other asset changes', () => {
    const changes = buildNetWorthChanges({
      beginningNetWorth: 150,
      endingNetWorth: 180,
      beginningGroups,
      endingGroups: { ...emptyGroups(), cash: 100, stocks: 80 },
      incomeExpense: { totalIncome: 0, totalExpenses: 0, netCashFlow: 0 },
      includeSurplus: true,
    })
    expect(changes.investmentValueChange).toBe(30)
    expect(changes.otherAssetChanges).toBe(0)
    expect(changes.totalChange).toBe(30)
  })

  it('returns null changes for the first period but keeps ending net worth', () => {
    const changes = buildNetWorthChanges({
      beginningNetWorth: null,
      endingNetWorth: 500,
      beginningGroups: null,
      endingGroups: { ...emptyGroups(), cash: 500 },
      incomeExpense: summary,
      includeSurplus: true,
    })
    expect(changes.beginningNetWorth).toBeNull()
    expect(changes.totalChange).toBeNull()
    expect(changes.otherAssetChanges).toBeNull()
    expect(changes.incomeExpenseSurplus).toBe(20)
    expect(changes.endingNetWorth).toBe(500)
  })
})

describe('surplus analysis preference', () => {
  it('defaults on and migrates historical settings', async () => {
    const database = makeDatabase()
    const created = await ensureSettings(database)
    expect(created.showSurplusInNetWorthChange).toBe(true)

    Reflect.deleteProperty(created, 'showSurplusInNetWorthChange')
    await database.settings.put(created)
    expect((await ensureSettings(database)).showSurplusInNetWorthChange).toBe(true)
  })

  it('persists the off state', async () => {
    const database = makeDatabase()
    await ensureSettings(database)
    await updateSettings({ showSurplusInNetWorthChange: false }, database)
    expect((await ensureSettings(database)).showSurplusInNetWorthChange).toBe(false)
  })
})
