import type { Asset, Liability } from './types'

export interface StockExposure {
  key: string
  label: string
  value: number
  shareOfStocks: number
  shareOfNetWorth: number | null
}

export interface PortfolioRiskSummary {
  totalAssets: number
  totalLiabilities: number
  netWorth: number
  stockValue: number
  stockShareOfNetWorth: number | null
  tickers: StockExposure[]
  sectors: StockExposure[]
}

export interface StressTestResult {
  impact: number
  projectedStockValue: number
  projectedNetWorth: number
}

function exposures(
  entries: Map<string, { label: string; value: number }>,
  stockValue: number,
  netWorth: number,
): StockExposure[] {
  return [...entries.entries()]
    .map(([key, entry]) => ({
      key,
      label: entry.label,
      value: entry.value,
      shareOfStocks: stockValue > 0 ? entry.value / stockValue : 0,
      shareOfNetWorth: netWorth > 0 ? entry.value / netWorth : null,
    }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
}

export function calculatePortfolioRisk(
  assets: Asset[],
  liabilities: Liability[],
): PortfolioRiskSummary {
  const activeAssets = assets.filter((asset) => !asset.archived)
  const totalAssets = activeAssets.reduce((total, asset) => total + asset.value, 0)
  const totalLiabilities = liabilities.reduce((total, liability) => total + liability.amount, 0)
  const netWorth = totalAssets - totalLiabilities
  const stocks = activeAssets.filter((asset) => asset.group === 'stocks' && asset.value > 0)
  const stockValue = stocks.reduce((total, asset) => total + asset.value, 0)
  const tickerValues = new Map<string, { label: string; value: number; sectors: Set<string> }>()
  const sectorValues = new Map<string, { label: string; value: number }>()

  for (const asset of stocks) {
    const ticker = asset.symbol?.trim().toUpperCase() || asset.name.trim() || 'Unknown'
    const sector = asset.sector?.trim() || 'Unclassified'
    const tickerEntry = tickerValues.get(ticker) ?? {
      label: ticker,
      value: 0,
      sectors: new Set<string>(),
    }
    tickerEntry.value += asset.value
    tickerEntry.sectors.add(sector)
    tickerValues.set(ticker, tickerEntry)

    const sectorEntry = sectorValues.get(sector) ?? { label: sector, value: 0 }
    sectorEntry.value += asset.value
    sectorValues.set(sector, sectorEntry)
  }

  const tickers = new Map(
    [...tickerValues].map(([key, entry]) => [
      key,
      {
        label:
          entry.sectors.size > 1
            ? `${entry.label} (${[...entry.sectors].sort().join(', ')})`
            : entry.label,
        value: entry.value,
      },
    ]),
  )

  return {
    totalAssets,
    totalLiabilities,
    netWorth,
    stockValue,
    stockShareOfNetWorth: netWorth > 0 ? stockValue / netWorth : null,
    tickers: exposures(tickers, stockValue, netWorth),
    sectors: exposures(sectorValues, stockValue, netWorth),
  }
}

export function stressTestPortfolio(
  summary: PortfolioRiskSummary,
  priceChangePercent: number,
): StressTestResult {
  if (!Number.isFinite(priceChangePercent) || priceChangePercent < -300 || priceChangePercent > 300) {
    throw new RangeError('Price change must be between -300% and 300%.')
  }
  const rawImpact = Math.round((summary.stockValue * priceChangePercent) / 100)
  const projectedStockValue = Math.max(0, summary.stockValue + rawImpact)
  const impact = projectedStockValue - summary.stockValue
  return {
    impact,
    projectedStockValue,
    projectedNetWorth: summary.netWorth + impact,
  }
}
