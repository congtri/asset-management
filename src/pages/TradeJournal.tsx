import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Button,
  Card,
  ConfirmDialog,
  Field,
  InlineNotice,
  Modal,
  PageHeader,
  Segmented,
} from '../components/ui'
import { useToast } from '../components/toast'
import { db } from '../db/db'
import {
  deleteLatestStockTradeFill,
  recordStockTradeFill,
  TradeCashError,
  TradeFillError,
  type RecordTradeFillInput,
  type TradeCashMovement,
  type TradeFillErrorCode,
} from '../db/tradeJournal'
import { formatMoney, formatPercent, parseMoneyInput, parseQuantityInput } from '../domain/money'
import { formatShortDate, todayIso } from '../domain/periods'
import { buildTradeJournalCsv } from '../domain/tradeJournalCsv'
import { provisionalPnlOf, stockMarketPrices } from '../domain/tradeJournalValuation'
import type { Asset, StockTradeFill, TradeSide } from '../domain/types'
import { useI18n } from '../i18n'
import { downloadBlob } from '../lib/download'
import {
  loadTradeJournalPreferences,
  saveTradeJournalFeePercent,
  saveTradeJournalTaxPercent,
} from '../lib/tradeJournalPreferences'

const SALE_PROCEEDS_ASSET = 'Tiền bán cổ phiếu'

const TRADE_ERROR_MESSAGES: Record<TradeFillErrorCode, string> = {
  'invalid-symbol': 'Enter a valid stock symbol.',
  'invalid-fill': 'Check the quantity, price, fees, and taxes.',
  'invalid-date': 'Enter a valid trade date.',
  'out-of-order': 'Trade fills must be entered in date order for each symbol.',
  'fill-not-found': 'This trade fill no longer exists.',
  'not-latest-fill': 'Only the latest fill for a symbol can be deleted.',
  'position-changed': 'The holding changed after this fill, so it cannot be safely undone.',
  'position-not-found': 'No active holding exists for this symbol. Record a buy first.',
  'ambiguous-position': 'More than one active holding uses this symbol. Merge them before trading.',
  'untracked-position': 'This holding has no tracked share quantity.',
  'missing-cost-basis': 'Add a buy price or total cost to this holding before recording a fill.',
  'insufficient-quantity': 'The sell quantity exceeds the tracked holding.',
}

function realizedPnl(fills: StockTradeFill[]): number {
  return fills.reduce((total, fill) => total + (fill.realizedPnl ?? 0), 0)
}

function parsePercentInput(value: string): number | null {
  const normalized = value.trim().replace(/%/g, '').replace(',', '.')
  if (!normalized) return null
  const percent = Number(normalized)
  return Number.isFinite(percent) && percent >= 0 && percent <= 100 ? percent : null
}

export function TradeJournalPage() {
  const { t, locale } = useI18n()
  const { showToast } = useToast()
  const fills = useLiveQuery(() => db.tradeFills.toArray(), [], [])
  const assets = useLiveQuery(() => db.assets.toArray(), [], [])
  const [initialPreferences] = useState(loadTradeJournalPreferences)
  const [symbol, setSymbol] = useState('')
  const [date, setDate] = useState(todayIso())
  const [side, setSide] = useState<TradeSide>('buy')
  const [quantity, setQuantity] = useState('')
  const [price, setPrice] = useState('')
  const [fees, setFees] = useState(initialPreferences.feePercent)
  const [taxes, setTaxes] = useState(initialPreferences.taxPercent)
  const [plannedPrice, setPlannedPrice] = useState('')
  const [sector, setSector] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [pendingFill, setPendingFill] = useState<RecordTradeFillInput | null>(null)
  const [updateSaleProceeds, setUpdateSaleProceeds] = useState(true)
  const [fundingSource, setFundingSource] = useState('external')
  const [settlementError, setSettlementError] = useState<string | null>(null)
  const [fillToDelete, setFillToDelete] = useState<StockTradeFill | null>(null)
  const [deleting, setDeleting] = useState(false)

  const cashAssets = assets
    .filter(
      (asset) =>
        !asset.archived && (asset.group === 'cash' || asset.group === 'savings'),
    )
    .sort(
      (left, right) =>
        Number(right.name === SALE_PROCEEDS_ASSET) -
          Number(left.name === SALE_PROCEEDS_ASSET) ||
        right.value - left.value,
    )
  const saleProceedsAsset = assets.find(
    (asset) => asset.group === 'cash' && asset.name === SALE_PROCEEDS_ASSET,
  )
  const selectedFundingAsset = cashAssets.find((asset) => asset.id === fundingSource)
  const pendingGross = pendingFill
    ? pendingFill.quantity * pendingFill.price
    : 0
  const pendingDelta = pendingFill
    ? pendingFill.side === 'sell'
      ? pendingGross - pendingFill.fees - pendingFill.taxes
      : -(pendingGross + pendingFill.fees + pendingFill.taxes)
    : 0

  const quantityPreview = parseQuantityInput(quantity)
  const pricePreview = parseMoneyInput(price)
  const grossPreview =
    quantityPreview !== null &&
    pricePreview !== null &&
    quantityPreview > 0 &&
    pricePreview > 0
      ? quantityPreview * pricePreview
      : null
  const feePercent = parsePercentInput(fees)
  const taxPercent = side === 'sell' ? parsePercentInput(taxes) : 0
  const feePreview =
    grossPreview !== null && feePercent !== null
      ? Math.round((grossPreview * feePercent) / 100)
      : null
  const taxPreview =
    side === 'sell' && grossPreview !== null && taxPercent !== null
      ? Math.round((grossPreview * taxPercent) / 100)
      : null

  const sortedFills = [...fills].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      b.createdAt.localeCompare(a.createdAt) ||
      b.id.localeCompare(a.id),
  )
  const marketPriceBySymbol = stockMarketPrices(assets)
  const historyRows = sortedFills.map((fill) => {
    const marketPrice = marketPriceBySymbol.get(fill.symbol.trim().toUpperCase())
    return {
      fill,
      marketPrice,
      provisionalPnl: provisionalPnlOf(fill, marketPrice),
    }
  })
  const latestFillIds = new Set<string>()
  const seenSymbols = new Set<string>()
  for (const fill of sortedFills) {
    if (!seenSymbols.has(fill.symbol)) {
      latestFillIds.add(fill.id)
      seenSymbols.add(fill.symbol)
    }
  }
  const realized = realizedPnl(fills)
  const plannedFills = fills.filter((fill) => fill.plannedPrice !== undefined)
  const averageVariance =
    plannedFills.length > 0
      ? plannedFills.reduce((total, fill) => {
          const plannedPrice = fill.plannedPrice
          return plannedPrice === undefined
            ? total
            : total + Math.abs(fill.price - plannedPrice) / plannedPrice
        }, 0) / plannedFills.length
      : null

  const exportCsv = () => {
    if (historyRows.length === 0) return
    const csv = buildTradeJournalCsv(historyRows, {
      date: t('Date'),
      symbol: t('Symbol'),
      sector: t('Sector'),
      side: t('Side'),
      quantity: t('Quantity'),
      executionPrice: t('Execution price'),
      plannedPrice: t('Planned price'),
      marketPriceToday: t('Market price today'),
      fees: t('Fees'),
      taxes: t('Taxes'),
      realizedPnl: t('Realized P&L'),
      provisionalPnl: t('Provisional P&L'),
      note: t('Thesis / notes'),
      buy: t('Buy'),
      sell: t('Sell'),
    })
    downloadBlob(
      `trade-journal-${todayIso()}.csv`,
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    )
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    const parsedQuantity = parseQuantityInput(quantity)
    const parsedPrice = parseMoneyInput(price)
    const parsedFeePercent = parsePercentInput(fees)
    const parsedTaxPercent = side === 'sell' ? parsePercentInput(taxes) : 0
    const parsedPlannedPrice = plannedPrice.trim() ? parseMoneyInput(plannedPrice) : undefined

    if (!symbol.trim()) {
      setError(t('Enter a valid stock symbol.'))
      return
    }
    if (parsedQuantity === null || !Number.isInteger(parsedQuantity) || parsedQuantity <= 0) {
      setError(t('Enter a whole number of shares greater than zero.'))
      return
    }
    if (
      parsedPrice === null ||
      parsedPrice <= 0 ||
      parsedFeePercent === null ||
      parsedTaxPercent === null ||
      (plannedPrice.trim() && (parsedPlannedPrice == null || parsedPlannedPrice <= 0))
    ) {
      setError(t('Check the quantity, price, fees, and taxes.'))
      return
    }

    const grossAmount = parsedQuantity * parsedPrice
    const feeAmount = Math.round((grossAmount * parsedFeePercent) / 100)
    const taxAmount =
      side === 'sell' ? Math.round((grossAmount * parsedTaxPercent) / 100) : 0
    if (
      !Number.isSafeInteger(grossAmount) ||
      !Number.isSafeInteger(feeAmount) ||
      !Number.isSafeInteger(taxAmount)
    ) {
      setError(t('Check the quantity, price, fees, and taxes.'))
      return
    }

    setPendingFill({
      symbol,
      date,
      side,
      quantity: parsedQuantity,
      price: parsedPrice,
      fees: feeAmount,
      taxes: taxAmount,
      ...(typeof parsedPlannedPrice === 'number'
        ? { plannedPrice: parsedPlannedPrice }
        : {}),
      ...(sector.trim() ? { sector: sector.trim() } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    })
    setSettlementError(null)
    setUpdateSaleProceeds(true)
    if (side === 'buy') {
      const preferredSource =
        cashAssets.find((asset) => asset.name === SALE_PROCEEDS_ASSET) ?? cashAssets[0]
      setFundingSource(preferredSource?.id ?? 'external')
    }
  }

  const confirmSave = async () => {
    if (!pendingFill) return
    const cashMovement: TradeCashMovement =
      pendingFill.side === 'sell'
        ? updateSaleProceeds
          ? { target: 'sale-proceeds', delta: pendingDelta }
          : { target: 'external' }
        : fundingSource === 'external'
          ? { target: 'external' }
          : { target: 'asset', assetId: fundingSource, delta: pendingDelta }

    setSaving(true)
    setSettlementError(null)
    try {
      await recordStockTradeFill(pendingFill, db, cashMovement)
      setQuantity('')
      setPrice('')
      setPlannedPrice('')
      setNote('')
      setPendingFill(null)
      showToast(
        t(
          cashMovement.target !== 'external' && pendingDelta !== 0
            ? 'Trade fill saved and assets updated.'
            : 'Trade fill saved and stock holding updated.',
        ),
      )
    } catch (caught) {
      if (caught instanceof TradeCashError) {
        setSettlementError(t('The selected money source no longer exists.'))
      } else if (caught instanceof TradeFillError) {
        setSettlementError(t(TRADE_ERROR_MESSAGES[caught.code]))
      } else {
        console.error('Failed to save stock trade fill', caught)
        setSettlementError(t('Could not save this trade fill.'))
      }
    } finally {
      setSaving(false)
    }
  }

  const deleteFill = async () => {
    if (!fillToDelete) return
    setDeleting(true)
    try {
      await deleteLatestStockTradeFill(fillToDelete.id)
      setFillToDelete(null)
      showToast(t('Latest trade fill deleted and holding restored.'))
    } catch (caught) {
      if (caught instanceof TradeCashError) {
        showToast(t('The selected money source no longer exists.'), 'error')
      } else if (caught instanceof TradeFillError) {
        showToast(t(TRADE_ERROR_MESSAGES[caught.code]), 'error')
      } else {
        console.error('Failed to undo stock trade fill', caught)
        showToast(t('Could not undo this trade fill.'), 'error')
      }
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <PageHeader
        title={t('Stock trade journal')}
        subtitle={t('Record stock fills and keep tracked share quantities in sync.')}
      />

      <Card
        title={t('Record a fill')}
        subtitle={t('Costs are included in weighted-average cost basis.')}
      >
        <p className="muted small trade-journal-note">
          {t(
            'This updates stock holdings. You can also move money in a cash or savings asset when saving; nothing changes until you confirm. Existing holdings are treated as the starting position; do not re-enter trades already included in their quantity and cost basis.',
          )}
        </p>
        <form className="form trade-fill-form" onSubmit={(event) => void submit(event)}>
          <div className="form-grid form-grid-3">
            <Field label={t('Symbol')} htmlFor="trade-symbol">
              <input
                id="trade-symbol"
                className="input"
                value={symbol}
                onChange={(event) => setSymbol(event.target.value.toUpperCase())}
                placeholder="FPT"
                autoComplete="off"
                required
              />
            </Field>
            <Field label={t('Date')} htmlFor="trade-date">
              <input
                id="trade-date"
                className="input"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                required
              />
            </Field>
            <div className="field">
              <span className="field-label">{t('Trade side')}</span>
              <Segmented
                value={side}
                options={[
                  { value: 'buy', label: t('Buy') },
                  { value: 'sell', label: t('Sell') },
                ]}
                onChange={setSide}
                ariaLabel={t('Trade side')}
                fullWidth
              />
            </div>
          </div>

          <div className="form-grid form-grid-3">
            <Field label={t('Quantity (shares)')} htmlFor="trade-quantity">
              <input
                id="trade-quantity"
                className="input num"
                type="number"
                min="1"
                step="1"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                required
              />
            </Field>
            <Field label={t('Execution price')} htmlFor="trade-price">
              <input
                id="trade-price"
                className="input num"
                inputMode="decimal"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                placeholder="100,000"
                required
              />
            </Field>
            <Field label={t('Planned price')} htmlFor="trade-planned-price" hint={t('Optional')}>
              <input
                id="trade-planned-price"
                className="input num"
                inputMode="decimal"
                value={plannedPrice}
                onChange={(event) => setPlannedPrice(event.target.value)}
                placeholder={t('Optional')}
              />
            </Field>
          </div>

          <div className="form-grid form-grid-3">
            <Field label={t('Fee (%)')} htmlFor="trade-fees">
              <input
                id="trade-fees"
                className="input num"
                inputMode="decimal"
                value={fees}
                onChange={(event) => {
                  setFees(event.target.value)
                  saveTradeJournalFeePercent(event.target.value)
                }}
              />
            </Field>
            <Field label={t('Sell tax (%)')} htmlFor="trade-taxes">
              <input
                id="trade-taxes"
                className="input num"
                inputMode="decimal"
                value={taxes}
                onChange={(event) => {
                  setTaxes(event.target.value)
                  saveTradeJournalTaxPercent(event.target.value)
                }}
                disabled={side === 'buy'}
              />
            </Field>
            <Field label={t('Sector')} htmlFor="trade-sector" hint={t('Optional')}>
              <input
                id="trade-sector"
                className="input"
                value={sector}
                onChange={(event) => setSector(event.target.value)}
                placeholder={t('e.g. Banking, Technology')}
              />
            </Field>
          </div>
          {side === 'buy' ? (
            <p className="muted small">{t('Tax applies to sells only.')}</p>
          ) : null}
          {feePreview !== null ? (
            <p className="muted small trade-fee-preview">
              {t('Fee amount')}: {formatMoney(feePreview, locale)}
              {side === 'sell' && taxPreview !== null
                ? ` · ${t('Tax amount')}: ${formatMoney(taxPreview, locale)}`
                : ''}
            </p>
          ) : null}

          <Field label={t('Thesis / notes')} htmlFor="trade-note" hint={t('Optional')}>
            <textarea
              id="trade-note"
              className="input textarea"
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>

          {error ? <p className="form-error">{error}</p> : null}
          <div className="trade-fill-actions">
            <Button type="submit" loading={saving}>
              {t('Save trade fill')}
            </Button>
          </div>
        </form>
      </Card>

      <div className="trade-summary-grid">
        <Card title={t('Recorded fills')}>
          <strong className="tool-metric-value num">{fills.length}</strong>
        </Card>
        <Card title={t('Realized P&L')}>
          <strong className={`tool-metric-value num ${realized >= 0 ? 'gain-up' : 'gain-down'}`}>
            {formatMoney(realized, locale, { signed: true })}
          </strong>
        </Card>
        <Card title={t('Average absolute variance vs plan')}>
          <strong className="tool-metric-value num">
            {averageVariance === null ? '—' : formatPercent(averageVariance, locale)}
          </strong>
        </Card>
      </div>

      <Card
        title={t('Trade history')}
        subtitle={t(
          "Realized P&L uses weighted-average cost and includes sell fees and taxes. Provisional P&L values buy fills at today's market price and deducts buy fees and taxes.",
        )}
        actions={
          <Button
            variant="soft"
            size="sm"
            icon="download"
            onClick={exportCsv}
            disabled={historyRows.length === 0}
            title={historyRows.length === 0 ? t('No stock trade fills recorded yet.') : undefined}
          >
            {t('Export CSV')}
          </Button>
        }
        className="trade-history-card"
        padded={false}
      >
        {historyRows.length === 0 ? (
          <p className="muted empty-state">{t('No stock trade fills recorded yet.')}</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table trade-history-table">
              <thead>
                <tr>
                  <th>{t('Date')}</th>
                  <th>{t('Symbol')}</th>
                  <th>{t('Sector')}</th>
                  <th>{t('Side')}</th>
                  <th className="right">{t('Quantity')}</th>
                  <th className="right">{t('Execution price')}</th>
                  <th className="right">{t('Planned price')}</th>
                  <th className="right">{t('Market price today')}</th>
                  <th className="right">{t('Fees')}</th>
                  <th className="right">{t('Taxes')}</th>
                  <th className="right">{t('Realized P&L')}</th>
                  <th className="right">{t('Provisional P&L')}</th>
                  <th>{t('Thesis / notes')}</th>
                  <th>{t('Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {historyRows.map(({ fill, marketPrice, provisionalPnl }) => (
                  <tr key={fill.id}>
                    <td className="trade-date-cell">{formatShortDate(fill.date, locale)}</td>
                    <td><strong>{fill.symbol}</strong></td>
                    <td className="trade-sector-cell" title={fill.sector}>
                      {fill.sector || '—'}
                    </td>
                    <td>
                      <span className={`badge ${fill.side === 'buy' ? 'badge-info' : 'badge-gold'}`}>
                        {t(fill.side === 'buy' ? 'Buy' : 'Sell')}
                      </span>
                    </td>
                    <td className="right num">{fill.quantity}</td>
                    <td className="right num">{formatMoney(fill.price, locale)}</td>
                    <td className="right num">
                      {fill.plannedPrice === undefined ? '—' : formatMoney(fill.plannedPrice, locale)}
                    </td>
                    <td className="right num">
                      {marketPrice === undefined ? '—' : formatMoney(marketPrice, locale)}
                    </td>
                    <td className="right num">{formatMoney(fill.fees, locale)}</td>
                    <td className="right num">{formatMoney(fill.taxes, locale)}</td>
                    <td
                      className={`right num ${
                        fill.realizedPnl === undefined
                          ? ''
                          : fill.realizedPnl >= 0
                            ? 'gain-up'
                            : 'gain-down'
                      }`}
                    >
                      {fill.realizedPnl === undefined
                        ? '—'
                        : formatMoney(fill.realizedPnl, locale, { signed: true })}
                    </td>
                    <td
                      className={`right num ${
                        provisionalPnl === null
                          ? ''
                          : provisionalPnl >= 0
                            ? 'gain-up'
                            : 'gain-down'
                      }`}
                    >
                      {provisionalPnl === null
                        ? '—'
                        : formatMoney(provisionalPnl, locale, { signed: true })}
                    </td>
                    <td className="note-cell" title={fill.note}>
                      {fill.note || '—'}
                    </td>
                    <td>
                      {latestFillIds.has(fill.id) ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="trash"
                          aria-label={t('Delete trade fill')}
                          onClick={() => setFillToDelete(fill)}
                        />
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <ConfirmDialog
        open={Boolean(fillToDelete)}
        title={t('Undo latest trade fill?')}
        body={t(
          'This removes the journal entry, reverses its quantity and cost-basis change, and reverses any cash update. Only the latest fill can be undone.',
        )}
        confirmLabel={t('Undo fill')}
        cancelLabel={t('Cancel')}
        onConfirm={() => void deleteFill()}
        onClose={() => setFillToDelete(null)}
        busy={deleting}
      />
      <Modal
        open={pendingFill !== null}
        title={t('Confirm trade')}
        onClose={() => {
          if (!saving) {
            setPendingFill(null)
            setSettlementError(null)
          }
        }}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setPendingFill(null)}
              disabled={saving}
            >
              {t('Cancel')}
            </Button>
            <Button onClick={() => void confirmSave()} loading={saving}>
              {t('Confirm and save')}
            </Button>
          </>
        }
      >
        {pendingFill && (
          <div className="trade-settlement">
            <section className="trade-settlement-summary">
              <h3>{t('Trade summary')}</h3>
              <dl>
                <div>
                  <dt>{t('Symbol')}</dt>
                  <dd>{pendingFill.symbol.toUpperCase()}</dd>
                </div>
                <div>
                  <dt>{t('Trade side')}</dt>
                  <dd>{t(pendingFill.side === 'buy' ? 'Buy' : 'Sell')}</dd>
                </div>
                <div>
                  <dt>{t('Quantity (shares)')}</dt>
                  <dd>{pendingFill.quantity}</dd>
                </div>
                <div>
                  <dt>{t('Execution price')}</dt>
                  <dd>{formatMoney(pendingFill.price, locale)}</dd>
                </div>
                <div>
                  <dt>
                    {t(
                      pendingFill.side === 'sell'
                        ? 'Net proceeds (after fees and taxes)'
                        : 'Total cost (including fees and taxes)',
                    )}
                  </dt>
                  <dd>
                    {formatMoney(
                      pendingFill.side === 'sell' ? pendingDelta : -pendingDelta,
                      locale,
                    )}
                  </dd>
                </div>
              </dl>
            </section>

            {pendingFill.side === 'sell' ? (
              <section className="trade-settlement-cash">
                <label className="trade-cash-toggle">
                  <input
                    type="checkbox"
                    checked={updateSaleProceeds}
                    onChange={(event) => setUpdateSaleProceeds(event.target.checked)}
                  />
                  <span>{t('Update assets')}</span>
                </label>
                {updateSaleProceeds ? (
                  <div className="trade-cash-details">
                    <p>
                      <span>{t('Add proceeds to')}</span>
                      <strong>{SALE_PROCEEDS_ASSET}</strong>
                    </p>
                    <p>
                      <span>{t('Existing balance')}</span>
                      <strong>{formatMoney(saleProceedsAsset?.value ?? 0, locale)}</strong>
                    </p>
                    <p>
                      <span>{t('Balance after trade')}</span>
                      <strong>
                        {formatMoney((saleProceedsAsset?.value ?? 0) + pendingDelta, locale)}
                      </strong>
                    </p>
                    {!saleProceedsAsset && (
                      <p className="muted small">{t('Will create this item.')}</p>
                    )}
                  </div>
                ) : (
                  <p className="muted small">
                    {t('Only save the journal entry, without updating assets.')}
                  </p>
                )}
                <p className="muted small">{t("The proceeds are added to the 'Tiền bán cổ phiếu' cash asset.")}</p>
              </section>
            ) : (
              <section className="trade-settlement-cash">
                {cashAssets.length === 0 && (
                  <InlineNotice>{t('No cash or savings assets available.')}</InlineNotice>
                )}
                <Field label={t('Money source')} htmlFor="trade-money-source">
                  <select
                    id="trade-money-source"
                    className="input"
                    value={fundingSource}
                    onChange={(event) => setFundingSource(event.target.value)}
                  >
                    {cashAssets.map((asset: Asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.name} — {formatMoney(asset.value, locale)}
                      </option>
                    ))}
                    <option value="external">{t('Other source (do not deduct any asset)')}</option>
                  </select>
                </Field>
                {selectedFundingAsset ? (
                  <div className="trade-cash-details">
                    <p>
                      <span>{t('Existing balance')}</span>
                      <strong>{formatMoney(selectedFundingAsset.value, locale)}</strong>
                    </p>
                    <p>
                      <span>{t('Balance after trade')}</span>
                      <strong
                        className={
                          selectedFundingAsset.value + pendingDelta < 0 ? 'neg' : ''
                        }
                      >
                        {formatMoney(selectedFundingAsset.value + pendingDelta, locale)}
                      </strong>
                    </p>
                    {selectedFundingAsset.value + pendingDelta < 0 && (
                      <InlineNotice tone="warning">
                        {t('The selected source will go negative.')}
                      </InlineNotice>
                    )}
                  </div>
                ) : (
                  <p className="muted small">
                    {fundingSource === 'external'
                      ? t('No asset will be changed.')
                      : t('The selected money source no longer exists.')}
                  </p>
                )}
                <p className="muted small">
                  {t(
                    'Cash and savings assets can fund the purchase. Choose another source if the money comes from outside the portfolio.',
                  )}
                </p>
              </section>
            )}

            {settlementError && <InlineNotice tone="danger">{settlementError}</InlineNotice>}
          </div>
        )}
      </Modal>
    </>
  )
}
