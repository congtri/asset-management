import {
  ASSET_GROUPS,
  type AssetGroup,
  type AssetGroupAssumption,
  type HistoricalReturnRow,
} from './types'
import { weightFor } from './portfolioAllocation'

export interface BacktestInput {
  allocation: Partial<Record<AssetGroup, number>>
  assetGroups: readonly AssetGroupAssumption[]
  historicalReturns: readonly HistoricalReturnRow[]
  startingValue: number
}

export interface BacktestRowResult {
  label: string
  portfolioReturn: number | null
  endingValue: number | null
  missing: AssetGroup[]
}

export interface BacktestResult {
  status: 'ok' | 'incomplete'
  rows: BacktestRowResult[]
  finalValue: number | null
  totalReturn: number | null
  cagr: number | null
  best: BacktestRowResult | null
  worst: BacktestRowResult | null
  missing: AssetGroup[]
}

/**
 * Compounds user-supplied annual returns using the target weights. The app
 * never invents historical data; missing rows or group returns stay missing.
 */
export function backtestAllocation(input: BacktestInput): BacktestResult {
  const enabled = new Set(
    input.assetGroups.filter((entry) => entry.enabled).map((entry) => entry.group),
  )
  const rows: BacktestRowResult[] = []
  let value = input.startingValue
  let broken = false
  const missingAll = new Set<AssetGroup>()

  for (const row of input.historicalReturns) {
    if (broken) {
      rows.push({ label: row.label, portfolioReturn: null, endingValue: null, missing: [] })
      continue
    }
    const missing: AssetGroup[] = []
    let portfolioReturn = 0
    for (const group of ASSET_GROUPS) {
      const weight = weightFor(input.allocation, group)
      if (weight <= 0) continue
      if (!enabled.has(group)) continue
      const annual = row.returns[group]
      if (annual === undefined || !Number.isFinite(annual) || annual <= -1) {
        missing.push(group)
        missingAll.add(group)
        continue
      }
      portfolioReturn += weight * annual
    }
    if (missing.length > 0) {
      broken = true
      rows.push({
        label: row.label,
        portfolioReturn: null,
        endingValue: null,
        missing,
      })
      continue
    }
    value *= 1 + portfolioReturn
    rows.push({
      label: row.label,
      portfolioReturn,
      endingValue: value,
      missing: [],
    })
  }

  const valid = rows.filter(
    (row): row is BacktestRowResult & { portfolioReturn: number; endingValue: number } =>
      row.portfolioReturn !== null && row.endingValue !== null,
  )
  if (valid.length === 0) {
    return {
      status: 'incomplete',
      rows,
      finalValue: null,
      totalReturn: null,
      cagr: null,
      best: null,
      worst: null,
      missing: [...missingAll],
    }
  }

  const finalValue = broken ? null : (valid.at(-1)?.endingValue ?? null)
  const totalReturn =
    finalValue !== null && input.startingValue > 0
      ? finalValue / input.startingValue - 1
      : null
  const years = valid.length
  const cagr =
    finalValue !== null && input.startingValue > 0 && years > 0
      ? (finalValue / input.startingValue) ** (1 / years) - 1
      : null
  const sorted = [...valid].sort(
    (a, b) => (a.portfolioReturn ?? 0) - (b.portfolioReturn ?? 0),
  )

  return {
    status: missingAll.size > 0 || valid.length !== rows.length ? 'incomplete' : 'ok',
    rows,
    finalValue,
    totalReturn,
    cagr,
    best: sorted.at(-1) ?? null,
    worst: sorted[0] ?? null,
    missing: [...missingAll],
  }
}
