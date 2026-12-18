import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import { formatMoney, formatNumber, formatPercent } from '../domain/money'
import { formatDateTime, periodLabel, snapshotLabel } from '../domain/periods'
import type {
  AllocationSlice,
  Flows,
  IncomeExpenseSummary,
  NetWorthChanges,
} from '../domain/netWorth'
import type { HistoryLine, HoldingLine, ReportModel } from '../domain/reportPdf'
import { GROUP_META, type Locale } from '../domain/types'
import type { Translate } from '../i18n'

export interface FontFile {
  latin: Uint8Array
  vietnamese: Uint8Array
}

export interface ReportFonts {
  regular: FontFile
  bold: FontFile
}

type Color = ReturnType<typeof rgb>

const PAGE_WIDTH = 595.28
const PAGE_HEIGHT = 841.89
const MARGIN = 48
const CONTENT_RIGHT = PAGE_WIDTH - MARGIN
const BOTTOM_LIMIT = MARGIN + 28

const INK = rgb(0.078, 0.125, 0.106)
const MUTED = rgb(0.412, 0.471, 0.435)
const LINE = rgb(0.875, 0.898, 0.863)
const TRACK = rgb(0.929, 0.945, 0.918)
const ACCENT = rgb(0.059, 0.42, 0.31)
const DANGER = rgb(0.702, 0.251, 0.184)

function hexColor(hex: string): Color {
  const value = Number.parseInt(hex.slice(1), 16)
  return rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255)
}

/**
 * Be Vietnam Pro is split into a Latin and a Vietnamese subset. Each character
 * is drawn with whichever face has its glyph, so the two subsets work together.
 */
interface Face {
  vietnamese: PDFFont
  latin: PDFFont
  vietnameseHas: (codePoint: number) => boolean
}

interface Run {
  text: string
  font: PDFFont
}

function runsOf(face: Face, text: string): Run[] {
  const runs: Run[] = []
  for (const char of text) {
    const font = face.vietnameseHas(char.codePointAt(0) ?? 0) ? face.vietnamese : face.latin
    const last = runs.at(-1)
    if (last && last.font === font) last.text += char
    else runs.push({ text: char, font })
  }
  return runs
}

function widthOf(face: Face, text: string, size: number): number {
  return runsOf(face, text).reduce((sum, run) => sum + run.font.widthOfTextAtSize(run.text, size), 0)
}

function fit(face: Face, text: string, size: number, maxWidth: number): string {
  if (widthOf(face, text, size) <= maxWidth) return text
  let shortened = text
  while (shortened.length > 1 && widthOf(face, `${shortened}...`, size) > maxWidth) {
    shortened = shortened.slice(0, -1)
  }
  return `${shortened.trimEnd()}...`
}

type Align = 'left' | 'right' | 'center'

function drawText(
  page: PDFPage,
  face: Face,
  text: string,
  options: { x: number; y: number; size: number; color?: Color; align?: Align },
): void {
  const { x, y, size, color = INK, align = 'left' } = options
  const width = widthOf(face, text, size)
  let cursor = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x
  for (const run of runsOf(face, text)) {
    page.drawText(run.text, { x: cursor, y, size, font: run.font, color })
    cursor += run.font.widthOfTextAtSize(run.text, size)
  }
}

function drawDonut(
  page: PDFPage,
  center: { x: number; y: number },
  radii: { outer: number; inner: number },
  slices: AllocationSlice[],
): void {
  const visible = slices.filter((slice) => slice.share > 0.0001)
  if (visible.length === 0) {
    drawRing(page, center, radii, 0, Math.PI * 2, TRACK)
    return
  }
  let start = 0
  for (const slice of visible) {
    const end = start + slice.share * Math.PI * 2
    drawRing(page, center, radii, start, end, hexColor(GROUP_META[slice.group].color))
    start = end
  }
}

/** Approximates an annulus sector with a polygon; angles run clockwise from 12 o'clock. */
function drawRing(
  page: PDFPage,
  center: { x: number; y: number },
  radii: { outer: number; inner: number },
  start: number,
  end: number,
  color: Color,
): void {
  const steps = Math.max(2, Math.ceil(((end - start) * 180) / Math.PI / 1.5))
  const points: Array<[number, number]> = []
  for (let step = 0; step <= steps; step++) {
    const angle = start + ((end - start) * step) / steps
    points.push([radii.outer * Math.sin(angle), -radii.outer * Math.cos(angle)])
  }
  for (let step = steps; step >= 0; step--) {
    const angle = start + ((end - start) * step) / steps
    points.push([radii.inner * Math.sin(angle), -radii.inner * Math.cos(angle)])
  }
  const path = points
    .map(([px, py], index) => `${index === 0 ? 'M' : 'L'}${px.toFixed(2)} ${py.toFixed(2)}`)
    .join(' ')
  page.drawSvgPath(`${path} Z`, { x: center.x, y: center.y, color })
}

export async function renderReportPdf(
  model: ReportModel,
  options: { fonts: ReportFonts; t: Translate; locale: Locale },
): Promise<Uint8Array> {
  const { fonts, t, locale } = options
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)

  const embed = async (file: FontFile): Promise<Face> => {
    const vietnameseFont = fontkit.create(file.vietnamese)
    return {
      vietnamese: await doc.embedFont(file.vietnamese, { subset: false }),
      latin: await doc.embedFont(file.latin, { subset: false }),
      vietnameseHas: (codePoint) => vietnameseFont.hasGlyphForCodePoint(codePoint),
    }
  }
  const faces = { regular: await embed(fonts.regular), bold: await embed(fonts.bold) }
  const face = (weight: 'regular' | 'bold'): Face => faces[weight]

  const title =
    model.scope === 'quarter' && model.period
      ? periodLabel(model.period, locale)
      : t('Full report')
  const generated = formatDateTime(model.generatedAt, locale)
  const money = (value: number) => formatMoney(value, locale)
  const signedMoney = (value: number) => formatMoney(value, locale, { signed: true })
  const dash = '—'

  doc.setTitle(`${t('Asset Ledger')} · ${title}`)
  doc.setCreator(t('Asset Ledger'))

  let page!: PDFPage
  let y = 0
  const pages: PDFPage[] = []

  const newPage = () => {
    page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT])
    pages.push(page)
    y = PAGE_HEIGHT - MARGIN
  }
  const ensure = (space: number, onNewPage?: () => void) => {
    if (y - space < BOTTOM_LIMIT) {
      newPage()
      onNewPage?.()
    }
  }
  const rule = (at: number) => {
    page.drawLine({
      start: { x: MARGIN, y: at },
      end: { x: CONTENT_RIGHT, y: at },
      thickness: 0.6,
      color: LINE,
    })
  }
  const section = (label: string) => {
    ensure(40)
    y -= 22
    drawText(page, face('bold'), label, { x: MARGIN, y, size: 12, color: INK })
    y -= 8
    rule(y)
    y -= 12
  }

  newPage()

  drawText(page, face('bold'), t('Asset Ledger'), { x: MARGIN, y, size: 9, color: ACCENT })
  y -= 26
  drawText(page, face('bold'), title, { x: MARGIN, y, size: 24, color: INK })
  y -= 16
  drawText(page, face('regular'), `${t('Generated {date}', { date: generated })}`, {
    x: MARGIN,
    y,
    size: 9,
    color: MUTED,
  })
  y -= 30

  const chartCenter = { x: MARGIN + 92, y: y - 92 }
  drawDonut(page, chartCenter, { outer: 90, inner: 64 }, model.allocation)
  drawText(page, face('regular'), t('Total net worth'), {
    x: chartCenter.x,
    y: chartCenter.y + 8,
    size: 8,
    color: MUTED,
    align: 'center',
  })
  drawText(page, face('bold'), formatMoney(model.netWorth, locale, { compact: true }), {
    x: chartCenter.x,
    y: chartCenter.y - 10,
    size: 15,
    color: INK,
    align: 'center',
  })

  const legendX = MARGIN + 210
  let legendY = y - 8
  drawText(page, face('bold'), t('Allocation'), { x: legendX, y: legendY, size: 10, color: INK })
  legendY -= 8
  rule(legendY)
  legendY -= 18
  for (const slice of model.allocation) {
    page.drawRectangle({
      x: legendX,
      y: legendY - 1,
      width: 8,
      height: 8,
      color: hexColor(GROUP_META[slice.group].color),
    })
    drawText(page, face('regular'), t(GROUP_META[slice.group].label), {
      x: legendX + 16,
      y: legendY,
      size: 9.5,
    })
    drawText(page, face('regular'), money(slice.value), {
      x: CONTENT_RIGHT - 110,
      y: legendY,
      size: 9.5,
      align: 'right',
    })
    drawText(page, face('bold'), formatPercent(slice.share, locale), {
      x: CONTENT_RIGHT,
      y: legendY,
      size: 9.5,
      align: 'right',
    })
    legendY -= 19
  }
  drawText(
    page,
    face('regular'),
    t(model.fromSnapshot ? 'Shares use this period own total' : 'Live totals from current assets'),
    { x: legendX, y: legendY - 2, size: 8, color: MUTED },
  )
  y = Math.min(chartCenter.y - 90, legendY - 14)

  if (model.scope === 'quarter') {
    renderIncomeExpense(model.incomeExpense)
    if (model.netWorthChanges) {
      renderNetWorthChanges(
        model.netWorthChanges,
        model.showSurplusInNetWorthChange,
      )
    }
  } else {
    renderFlows(model.flows)
  }

  renderHoldings(model.holdings)
  if (model.liabilities > 0) renderLiabilities(model.liabilities)

  if (model.scope === 'full') renderHistory(model.history)

  pages.forEach((current, index) => {
    drawText(
      current,
      face('regular'),
      `${t('Asset Ledger')} · ${t('Page {page} of {pages}', { page: index + 1, pages: pages.length })}`,
      { x: PAGE_WIDTH / 2, y: MARGIN - 14, size: 8, color: MUTED, align: 'center' },
    )
  })

  return doc.save()

  function renderIncomeExpense(summary: IncomeExpenseSummary) {
    section(t('Income & expense report'))
    const rows: Array<[string, number, boolean]> = [
      [t('Total income'), summary.totalIncome, false],
      [t('Total expenses'), summary.totalExpenses, false],
      [t('Net cash flow'), summary.netCashFlow, true],
    ]
    for (const [label, value, signed] of rows) {
      ensure(18)
      drawText(page, face(signed ? 'bold' : 'regular'), label, {
        x: MARGIN,
        y,
        size: 10,
      })
      drawText(
        page,
        face(signed ? 'bold' : 'regular'),
        signed ? signedMoney(value) : money(value),
        {
          x: CONTENT_RIGHT,
          y,
          size: 10,
          align: 'right',
          color: signed && value < 0 ? DANGER : INK,
        },
      )
      y -= 18
    }
  }

  function renderNetWorthChanges(
    changes: NetWorthChanges,
    includeSurplus: boolean,
  ) {
    section(t('Net worth changes'))
    const rows: Array<[string, number | null, boolean, boolean]> = [
      [t('Beginning net worth'), changes.beginningNetWorth, false, false],
      ...(includeSurplus
        ? ([
            [
              t('Income-expense surplus (deficit)'),
              changes.incomeExpenseSurplus,
              true,
              false,
            ],
          ] as Array<[string, number | null, boolean, boolean]>)
        : []),
      [t('Investment value change'), changes.investmentValueChange, true, false],
      [t('Other asset changes'), changes.otherAssetChanges, true, false],
      [t('Total net worth change'), changes.totalChange, true, true],
      [t('Ending net worth'), changes.endingNetWorth, false, true],
    ]
    for (const [label, value, signed, strong] of rows) {
      ensure(18)
      drawText(page, face(strong ? 'bold' : 'regular'), label, {
        x: MARGIN,
        y,
        size: 10,
      })
      drawText(
        page,
        face(strong ? 'bold' : 'regular'),
        value === null ? dash : signed ? signedMoney(value) : money(value),
        {
          x: CONTENT_RIGHT,
          y,
          size: 10,
          align: 'right',
          color: value !== null && value < 0 ? DANGER : INK,
        },
      )
      y -= 18
    }
  }

  function renderFlows(flows: Flows) {
    section(t('Activity'))
    const rows: Array<[string, number]> = [
      [t('Income'), flows.income],
      [t('Expenses'), flows.expenses],
      [t('Interest paid'), flows.interestPaid],
      [t('Dividends and interest'), flows.passiveIncome],
      [t('Principal repaid'), flows.principalRepaid],
    ]
    for (const [label, value] of rows) {
      ensure(18)
      drawText(page, face('regular'), label, { x: MARGIN, y, size: 10 })
      drawText(page, face('regular'), money(value), { x: CONTENT_RIGHT, y, size: 10, align: 'right' })
      y -= 18
    }
  }

  function renderHoldings(holdings: HoldingLine[]) {
    section(t('Holdings'))
    if (holdings.length === 0) {
      drawText(page, face('regular'), t('No active assets'), { x: MARGIN, y, size: 10, color: MUTED })
      y -= 18
      return
    }

    const columns = [
      { label: t('Name'), x: MARGIN, width: 128, align: 'left' as Align },
      { label: t('Quantity'), x: MARGIN + 130, width: 72, align: 'right' as Align },
      { label: t('Buy price'), x: MARGIN + 204, width: 74, align: 'right' as Align },
      { label: t('Current price'), x: MARGIN + 280, width: 78, align: 'right' as Align },
      { label: t('Value'), x: MARGIN + 360, width: 90, align: 'right' as Align },
      { label: t('Gain / loss'), x: MARGIN + 452, width: CONTENT_RIGHT - (MARGIN + 452), align: 'right' as Align },
    ]
    const right = (column: (typeof columns)[number]) =>
      column.align === 'right' ? column.x + column.width : column.x

    const header = () => {
      for (const column of columns) {
        drawText(page, face('bold'), column.label.toUpperCase(), {
          x: right(column),
          y,
          size: 7,
          color: MUTED,
          align: column.align,
        })
      }
      y -= 6
      rule(y)
      y -= 12
    }

    ensure(40)
    header()

    for (const holding of holdings) {
      ensure(30, header)
      const qty = holding.quantity === undefined
        ? dash
        : `${formatNumber(holding.quantity, locale, 4)}${holding.unit ? ` ${holding.unit}` : ''}`
      const gain = holding.gain
      const nameFace = face('regular')
      drawText(page, face('bold'), fit(nameFace, holding.name, 9, columns[0].width), {
        x: columns[0].x,
        y,
        size: 9,
      })
      const detail = [t(GROUP_META[holding.group].label), holding.symbol].filter(Boolean).join(' · ')
      drawText(page, nameFace, fit(nameFace, detail, 7.5, columns[0].width), {
        x: columns[0].x,
        y: y - 11,
        size: 7.5,
        color: MUTED,
      })
      drawText(page, nameFace, fit(nameFace, qty, 8, columns[1].width), {
        x: right(columns[1]),
        y,
        size: 8,
        align: 'right',
      })
      drawText(page, nameFace, holding.buyPrice === undefined ? dash : money(holding.buyPrice), {
        x: right(columns[2]),
        y,
        size: 8,
        align: 'right',
      })
      drawText(page, nameFace, holding.unitPrice === undefined ? dash : money(holding.unitPrice), {
        x: right(columns[3]),
        y,
        size: 8,
        align: 'right',
      })
      drawText(page, face('bold'), money(holding.value), {
        x: right(columns[4]),
        y,
        size: 8.5,
        align: 'right',
      })
      if (gain) {
        const color = gain.delta >= 0 ? ACCENT : DANGER
        drawText(page, nameFace, formatMoney(gain.delta, locale, { compact: true, signed: true }), {
          x: right(columns[5]),
          y,
          size: 8,
          color,
          align: 'right',
        })
        drawText(page, nameFace, formatPercent(gain.percent, locale), {
          x: right(columns[5]),
          y: y - 11,
          size: 7.5,
          color,
          align: 'right',
        })
      } else {
        drawText(page, nameFace, dash, { x: right(columns[5]), y, size: 8, color: MUTED, align: 'right' })
      }
      y -= 30
      rule(y + 8)
    }
  }

  function renderLiabilities(total: number) {
    section(t('Liabilities'))
    ensure(18)
    drawText(page, face('regular'), t('Total liabilities'), { x: MARGIN, y, size: 10 })
    drawText(page, face('bold'), money(total), {
      x: CONTENT_RIGHT,
      y,
      size: 10,
      align: 'right',
    })
    y -= 18
  }

  function renderHistory(history: HistoryLine[]) {
    section(t('Snapshot history'))
    if (history.length === 0) {
      drawText(page, face('regular'), t('No snapshots yet.'), { x: MARGIN, y, size: 10, color: MUTED })
      y -= 18
      return
    }
    const header = () => {
      const columns: Array<[string, number, Align]> = [
        [t('Period'), MARGIN, 'left'],
        [t('Net worth'), 300, 'right'],
        [t('Origin'), 340, 'left'],
        [t('Change'), CONTENT_RIGHT, 'right'],
      ]
      for (const [label, x, align] of columns) {
        drawText(page, face('bold'), label.toUpperCase(), { x, y, size: 7, color: MUTED, align })
      }
      y -= 6
      rule(y)
      y -= 14
    }
    ensure(40)
    header()
    for (const line of history) {
      ensure(18, header)
      drawText(page, face('regular'), snapshotLabel(line.period, locale), {
        x: MARGIN,
        y,
        size: 10,
      })
      drawText(page, face('regular'), money(line.total), { x: 300, y, size: 10, align: 'right' })
      drawText(page, face('regular'), t(line.origin === 'captured' ? 'Captured' : 'Manual'), {
        x: 340,
        y,
        size: 9,
        color: MUTED,
      })
      drawText(
        page,
        face('regular'),
        line.change === null ? dash : signedMoney(line.change),
        {
          x: CONTENT_RIGHT,
          y,
          size: 10,
          align: 'right',
          color: line.change !== null && line.change < 0 ? DANGER : INK,
        },
      )
      y -= 18
    }
  }
}
