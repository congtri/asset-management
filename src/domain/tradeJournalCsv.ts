import type { StockTradeFill } from './types'

export interface TradeJournalCsvLabels {
  date: string
  symbol: string
  sector: string
  side: string
  quantity: string
  executionPrice: string
  plannedPrice: string
  marketPriceToday: string
  fees: string
  taxes: string
  realizedPnl: string
  provisionalPnl: string
  note: string
  buy: string
  sell: string
}

export interface TradeJournalCsvRow {
  fill: StockTradeFill
  marketPrice?: number
  provisionalPnl: number | null
}

function csvCell(value: string | number | undefined): string {
  if (value === undefined) return ''
  if (typeof value === 'number') return String(value)
  return `"${value.replace(/"/g, '""')}"`
}

export function buildTradeJournalCsv(
  rows: TradeJournalCsvRow[],
  labels: TradeJournalCsvLabels,
): string {
  const table: Array<Array<string | number | undefined>> = [
    [
      labels.date,
      labels.symbol,
      labels.sector,
      labels.side,
      labels.quantity,
      labels.executionPrice,
      labels.plannedPrice,
      labels.marketPriceToday,
      labels.fees,
      labels.taxes,
      labels.realizedPnl,
      labels.provisionalPnl,
      labels.note,
    ],
    ...rows.map(({ fill, marketPrice, provisionalPnl }) => [
      fill.date,
      fill.symbol,
      fill.sector,
      fill.side === 'buy' ? labels.buy : labels.sell,
      fill.quantity,
      fill.price,
      fill.plannedPrice,
      marketPrice,
      fill.fees,
      fill.taxes,
      fill.realizedPnl,
      provisionalPnl ?? undefined,
      fill.note,
    ]),
  ]
  return '\ufeff' + table.map((row) => row.map(csvCell).join(';')).join('\r\n')
}
