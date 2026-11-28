import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { renderReportPdf, type ReportFonts } from '../src/lib/pdfReport'
import { buildReportModel, reportFileName } from '../src/domain/reportPdf'
import { translate } from '../src/i18n/translate'
import type { Activity, Asset, Liability, Snapshot } from '../src/domain/types'

const now = new Date('2026-11-28T03:00:00.000Z')

const assets: Asset[] = [
  {
    id: 'a1',
    name: 'Salary account',
    group: 'cash',
    value: 150_000_000,
    archived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'a2',
    name: 'SJC gold',
    group: 'gold',
    value: 262_000_000,
    quantity: 2,
    unit: 'tael',
    unitPrice: 131_000_000,
    buyPrice: 100_000_000,
    priceKind: 'gold',
    symbol: 'SJL1L10',
    archived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'a3',
    name: 'Old car',
    group: 'other',
    value: 50_000_000,
    archived: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
]

const snapshots: Snapshot[] = [
  {
    id: 's1',
    period: '2026-Q3',
    groups: { cash: 120_000_000, savings: 0, stocks: 0, gold: 200_000_000, realEstate: 0, other: 0 },
    total: 320_000_000,
    origin: 'captured',
    createdAt: '2026-10-01T00:00:00.000Z',
  },
  {
    id: 's2',
    period: '2026-Q4',
    groups: { cash: 150_000_000, savings: 0, stocks: 0, gold: 262_000_000, realEstate: 0, other: 0 },
    total: 412_000_000,
    origin: 'manual',
    createdAt: '2026-11-01T00:00:00.000Z',
  },
]

const activities: Activity[] = [
  { id: 'i1', date: '2026-11-05', type: 'income', amount: 30_000_000, createdAt: '2026-11-05T00:00:00.000Z' },
  { id: 'i2', date: '2026-11-10', type: 'expense', amount: 10_000_000, createdAt: '2026-11-10T00:00:00.000Z' },
  { id: 'i3', date: '2026-11-15', type: 'dividend', amount: 2_000_000, createdAt: '2026-11-15T00:00:00.000Z' },
  { id: 'i4', date: '2026-08-01', type: 'income', amount: 99_000_000, createdAt: '2026-08-01T00:00:00.000Z' },
]

const mortgage: Liability = {
  id: 'mortgage',
  name: 'Mortgage',
  term: 'longTerm',
  amount: 20_000_000,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

describe('buildReportModel', () => {
  it('uses the saved snapshot for the current quarter and bridges from the previous one', () => {
    const model = buildReportModel({ scope: 'quarter', assets, activities, snapshots, now })
    expect(model.period).toBe('2026-Q4')
    expect(model.fromSnapshot).toBe(true)
    expect(model.netWorth).toBe(412_000_000)
    expect(model.bridge?.change).toBe(92_000_000)
    expect(model.bridge?.savings).toBe(20_000_000)
    expect(model.bridge?.passiveIncome).toBe(2_000_000)
    expect(model.bridge?.valuationAndOther).toBe(70_000_000)
    expect(model.flows.income).toBe(30_000_000)
    expect(model.history).toEqual([])
  })

  it('falls back to live totals when the current quarter has no snapshot', () => {
    const model = buildReportModel({ scope: 'quarter', assets, activities, snapshots: [], now })
    expect(model.fromSnapshot).toBe(false)
    expect(model.netWorth).toBe(412_000_000)
    expect(model.bridge?.change).toBeNull()
  })

  it('uses the latest dated snapshot for a quarter report', () => {
    const datedSnapshot: Snapshot = {
      id: 's-date',
      period: '2026-11-15',
      groups: {
        cash: 140_000_000,
        savings: 0,
        stocks: 0,
        gold: 260_000_000,
        realEstate: 0,
        other: 0,
      },
      liabilities: 20_000_000,
      total: 380_000_000,
      origin: 'captured',
      createdAt: '2026-11-15T12:00:00.000Z',
    }
    const model = buildReportModel({
      scope: 'quarter',
      assets,
      liabilities: [mortgage],
      activities,
      snapshots: [snapshots[0], datedSnapshot],
      now,
    })
    expect(model.fromSnapshot).toBe(true)
    expect(model.netWorth).toBe(380_000_000)
    expect(model.liabilities).toBe(20_000_000)
    expect(model.allocation.find((slice) => slice.group === 'gold')?.share).toBe(0.65)
    expect(model.bridge?.change).toBe(60_000_000)
  })

  it('subtracts saved liabilities while keeping allocation based on total assets', () => {
    const indebtedSnapshots = [
      snapshots[0],
      { ...snapshots[1], total: 392_000_000, liabilities: 20_000_000 },
    ]
    const model = buildReportModel({
      scope: 'quarter',
      assets,
      liabilities: [mortgage],
      activities,
      snapshots: indebtedSnapshots,
      now,
    })
    expect(model.netWorth).toBe(392_000_000)
    expect(model.liabilities).toBe(20_000_000)
    expect(model.allocation.find((slice) => slice.group === 'gold')?.share).toBe(
      262_000_000 / 412_000_000,
    )
    expect(model.bridge?.change).toBe(72_000_000)
  })

  it('computes full-report totals from active assets and all-time activity', () => {
    const model = buildReportModel({
      scope: 'full',
      assets,
      liabilities: [mortgage],
      activities,
      snapshots,
      now,
    })
    expect(model.netWorth).toBe(392_000_000)
    expect(model.liabilities).toBe(20_000_000)
    expect(model.bridge).toBeNull()
    expect(model.flows.income).toBe(129_000_000)
    expect(model.flows.passiveIncome).toBe(2_000_000)
  })

  it('lists snapshot history in period order with change vs the previous one', () => {
    const model = buildReportModel({ scope: 'full', assets, activities, snapshots, now })
    expect(model.history).toEqual([
      { period: '2026-Q3', total: 320_000_000, origin: 'captured', change: null },
      { period: '2026-Q4', total: 412_000_000, origin: 'manual', change: 92_000_000 },
    ])
  })

  it('excludes archived assets and sorts holdings by group then value', () => {
    const model = buildReportModel({ scope: 'full', assets, activities, snapshots, now })
    expect(model.holdings.map((holding) => holding.name)).toEqual(['Salary account', 'SJC gold'])
    expect(model.holdings[1].gain?.delta).toBe(62_000_000)
  })

  it('names files by quarter or by date', () => {
    const quarter = buildReportModel({ scope: 'quarter', assets, activities, snapshots, now })
    const full = buildReportModel({ scope: 'full', assets, activities, snapshots, now })
    expect(reportFileName(quarter)).toBe('asset-report-2026-Q4.pdf')
    expect(reportFileName(full)).toBe('asset-report-full-2026-11-28.pdf')
  })
})

describe('renderReportPdf', () => {
  const fontDir = join(process.cwd(), 'src', 'assets', 'fonts')
  const load = (name: string) => new Uint8Array(readFileSync(join(fontDir, name)))
  const fonts: ReportFonts = {
    regular: {
      latin: load('be-vietnam-pro-latin-400-normal.woff'),
      vietnamese: load('be-vietnam-pro-vietnamese-400-normal.woff'),
    },
    bold: {
      latin: load('be-vietnam-pro-latin-600-normal.woff'),
      vietnamese: load('be-vietnam-pro-vietnamese-600-normal.woff'),
    },
  }

  it('renders a quarter report with Vietnamese text', async () => {
    const model = buildReportModel({ scope: 'quarter', assets, activities, snapshots, now })
    const bytes = await renderReportPdf(model, {
      fonts,
      locale: 'vi',
      t: (key, params) => translate('vi', key, params),
    })
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1)
  })

  it('renders a full report and paginates long holdings lists', async () => {
    const many: Asset[] = Array.from({ length: 80 }, (_, index) => ({
      id: `m${index}`,
      name: `Holding ${index} with a fairly long descriptive name`,
      group: 'stocks',
      value: 1_000_000 + index,
      archived: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }))
    const model = buildReportModel({ scope: 'full', assets: many, activities, snapshots, now })
    const bytes = await renderReportPdf(model, {
      fonts,
      locale: 'en',
      t: (key, params) => translate('en', key, params),
    })
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBeGreaterThan(1)
  })
})
