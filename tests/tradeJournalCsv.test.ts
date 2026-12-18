import { describe, expect, it } from 'vitest'
import { buildTradeJournalCsv, type TradeJournalCsvLabels } from '../src/domain/tradeJournalCsv'
import type { StockTradeFill } from '../src/domain/types'

const labels: TradeJournalCsvLabels = {
  date: 'Ngày',
  symbol: 'Mã',
  sector: 'Ngành',
  side: 'Giao dịch',
  quantity: 'Số lượng',
  executionPrice: 'Giá khớp',
  plannedPrice: 'Giá dự kiến',
  marketPriceToday: 'Giá thị trường hôm nay',
  fees: 'Phí',
  taxes: 'Thuế',
  realizedPnl: 'Lãi/lỗ đã thực hiện',
  provisionalPnl: 'Lãi/lỗ tạm tính',
  note: 'Luận điểm / ghi chú',
  buy: 'Mua',
  sell: 'Bán',
}

function fill(overrides: Partial<StockTradeFill> = {}): StockTradeFill {
  return {
    id: 'fill-1',
    assetId: 'stock-1',
    symbol: 'FPT',
    date: '2026-01-02',
    side: 'buy',
    quantity: 10,
    price: 100_000,
    grossAmount: 1_000_000,
    fees: 1_500,
    taxes: 0,
    positionQuantityAfter: 10,
    positionCostAfter: 1_001_500,
    createdAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

describe('buildTradeJournalCsv', () => {
  it('exports a UTF-8 BOM header and fills with market price and provisional P&L', () => {
    const csv = buildTradeJournalCsv(
      [{ fill: fill(), marketPrice: 110_000, provisionalPnl: 98_500 }],
      labels,
    )
    const lines = csv.slice(1).split('\r\n')

    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(lines).toEqual([
      '"Ngày";"Mã";"Ngành";"Giao dịch";"Số lượng";"Giá khớp";"Giá dự kiến";"Giá thị trường hôm nay";"Phí";"Thuế";"Lãi/lỗ đã thực hiện";"Lãi/lỗ tạm tính";"Luận điểm / ghi chú"',
      '"2026-01-02";"FPT";;"Mua";10;100000;;110000;1500;0;;98500;',
    ])
  })

  it('quotes text fields and keeps empty optional values blank', () => {
    const csv = buildTradeJournalCsv(
      [
        {
          fill: fill({
            date: '2026-01-05',
            side: 'sell',
            quantity: 5,
            price: 150_000,
            fees: 10,
            taxes: 5,
            sector: 'Ngân hàng, tài chính',
            plannedPrice: undefined,
            realizedPnl: -1_250,
            note: 'Giữ "dài hạn"\nkiểm tra lại',
          }),
          marketPrice: 150_000,
          provisionalPnl: null,
        },
      ],
      labels,
    )

    const lines = csv.slice(1).split('\r\n')
    expect(lines[1]).toBe(
      '"2026-01-05";"FPT";"Ngân hàng, tài chính";"Bán";5;150000;;150000;10;5;-1250;;"Giữ ""dài hạn""\nkiểm tra lại"',
    )
  })

  it('returns only the header when there are no fills', () => {
    const csv = buildTradeJournalCsv([], labels)
    expect(csv.slice(1).split('\r\n')).toHaveLength(1)
  })
})
