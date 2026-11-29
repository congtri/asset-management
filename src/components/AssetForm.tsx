import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import {
  DEFAULT_GOLD_PRODUCT,
  GOLD_PRODUCTS,
  fetchGoldQuotes,
  goldPricePerUnit,
  goldProductCode,
  goldProductLabel,
} from '../domain/gold'
import { formatMoney, formatPercent, parseMoneyInput, parseQuantityInput, roundVnd } from '../domain/money'
import {
  ASSET_GROUPS,
  GROUP_META,
  type Asset,
  type AssetGroup,
  type PriceKind,
} from '../domain/types'
import { useI18n } from '../i18n'
import { Button, Field, Modal } from './ui'

const DEFAULT_UNITS: Record<AssetGroup, string> = {
  cash: '',
  savings: 'account',
  stocks: 'share',
  gold: 'tael',
  realEstate: 'm2',
  other: '',
}

function priceKindFor(group: AssetGroup): PriceKind | undefined {
  if (group === 'stocks') return 'stock'
  if (group === 'gold') return 'gold'
  return undefined
}

export function AssetForm({
  asset,
  open,
  onClose,
  onSaved,
}: {
  asset: Asset | null
  open: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const { t, locale } = useI18n()
  const [name, setName] = useState(asset?.name ?? '')
  const [group, setGroup] = useState<AssetGroup>(asset?.group ?? 'cash')
  const [track, setTrack] = useState(
    Boolean(asset?.quantity !== undefined && asset?.unitPrice !== undefined),
  )
  const [quantity, setQuantity] = useState(
    asset?.quantity !== undefined ? String(asset.quantity) : '',
  )
  const [unit, setUnit] = useState(asset?.unit ?? DEFAULT_UNITS[asset?.group ?? 'cash'])
  const [unitPrice, setUnitPrice] = useState(
    asset?.unitPrice !== undefined ? String(asset.unitPrice) : '',
  )
  const [buyPrice, setBuyPrice] = useState(
    asset?.buyPrice !== undefined ? String(asset.buyPrice) : '',
  )
  const [buyTotal, setBuyTotal] = useState(
    asset?.buyTotal !== undefined
      ? String(asset.buyTotal)
      : asset?.buyPrice !== undefined && asset?.quantity !== undefined
        ? String(roundVnd(asset.buyPrice * asset.quantity))
        : '',
  )
  const [value, setValue] = useState(asset ? String(asset.value) : '')
  const [symbol, setSymbol] = useState(asset?.symbol ?? '')
  const [sector, setSector] = useState(asset?.sector ?? '')
  const [note, setNote] = useState(asset?.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [fetchingQuote, setFetchingQuote] = useState(false)
  const [quoteError, setQuoteError] = useState(false)

  const priceKind = priceKindFor(group)
  const parsedQuantity = parseQuantityInput(quantity)
  const parsedUnitPrice = parseMoneyInput(unitPrice)
  const parsedBuyPrice = parseMoneyInput(buyPrice)
  const parsedBuyTotal = parseMoneyInput(buyTotal)
  const trackedValue =
    parsedQuantity !== null && parsedUnitPrice !== null
      ? roundVnd(parsedQuantity * parsedUnitPrice)
      : null

  const goldQuotes = useLiveQuery(
    () => db.quotes.where('kind').equals('gold').toArray(),
    [],
    [],
  )
  const selectedGoldCode = group === 'gold' ? goldProductCode(symbol) : null
  const latestGoldQuote = selectedGoldCode
    ? [...goldQuotes]
        .filter((quote) => quote.symbol === selectedGoldCode)
        .sort((a, b) => b.fetchedAt.localeCompare(a.fetchedAt))[0]
    : undefined
  const quoteBuyPerTael = latestGoldQuote?.buyBack
  const quoteSellPerTael = latestGoldQuote?.market
  const quoteBuyPerUnit = latestGoldQuote
    ? goldPricePerUnit(latestGoldQuote, 'buyBack', unit)
    : null
  const quoteSellPerUnit = latestGoldQuote
    ? goldPricePerUnit(latestGoldQuote, 'market', unit)
    : null

  const preservedAssetCost =
    asset?.buyTotal !== undefined &&
    parsedQuantity === asset.quantity &&
    (asset.buyPrice === undefined ? !buyPrice.trim() : asset.buyPrice === parsedBuyPrice)
      ? asset.buyTotal
      : null
  const trackedCost =
    group === 'gold'
      ? parsedBuyTotal
      : preservedAssetCost ??
        (parsedQuantity !== null && parsedBuyPrice !== null
          ? roundVnd(parsedQuantity * parsedBuyPrice)
          : null)
  // Gold gain/loss uses the shop buy-in price: the amount actually received.
  const trackedCurrent =
    group === 'gold' && parsedQuantity !== null && quoteBuyPerUnit !== null
      ? roundVnd(parsedQuantity * quoteBuyPerUnit)
      : trackedValue
  const trackedGain =
    trackedValue !== null &&
    trackedCurrent !== null &&
    trackedCost !== null &&
    trackedCost > 0
      ? trackedCurrent - trackedCost
      : null
  const trackedGainPercent =
    trackedGain !== null && trackedCost !== null && trackedCost > 0
      ? trackedGain / trackedCost
      : null

  const changeGroup = (next: AssetGroup) => {
    setGroup(next)
    const defaultUnit = DEFAULT_UNITS[next]
    const knownUnits = [
      ...Object.values(DEFAULT_UNITS),
      ...Object.values(DEFAULT_UNITS).map((value) => (value ? t(value) : '')),
    ]
    if (!unit || knownUnits.includes(unit)) {
      setUnit(defaultUnit ? t(defaultUnit) : '')
    }
    if (next === 'stocks' || next === 'gold') setTrack(true)
    if (next === 'gold') {
      const code = goldProductCode(symbol)
      setSymbol(
        GOLD_PRODUCTS.some((product) => product.code === code)
          ? code
          : DEFAULT_GOLD_PRODUCT,
      )
    } else {
      setSymbol('')
    }
  }

  const costPerUnit =
    group === 'gold' &&
    parsedQuantity !== null &&
    parsedQuantity > 0 &&
    parsedBuyTotal !== null
      ? roundVnd(parsedBuyTotal / parsedQuantity)
      : null

  const refreshGoldQuote = async () => {
    setFetchingQuote(true)
    setQuoteError(false)
    try {
      const quotes = await fetchGoldQuotes()
      await db.quotes.bulkPut([...quotes.values()])
      const quote = quotes.get(selectedGoldCode ?? goldProductCode(symbol))
      if (quote) {
        setUnitPrice(String(goldPricePerUnit(quote, 'buyBack', unit)))
      } else {
        setQuoteError(true)
      }
    } catch {
      setQuoteError(true)
    } finally {
      setFetchingQuote(false)
    }
  }

  const quantityField = (
    <Field label={t('Quantity')} htmlFor="asset-quantity">
      <input
        id="asset-quantity"
        className="input num"
        inputMode="decimal"
        value={quantity}
        onChange={(event) => setQuantity(event.target.value)}
        placeholder="10"
      />
    </Field>
  )

  const unitField = (
    <Field
      label={t('Unit')}
      htmlFor="asset-unit"
      hint={
        group === 'gold'
          ? t('Gold prices are per tael; chỉ, gram and other units are converted.')
          : undefined
      }
    >
      <input
        id="asset-unit"
        className="input"
        value={unit}
        onChange={(event) => {
          const nextUnit = event.target.value
          setUnit(nextUnit)
          if (group === 'gold' && latestGoldQuote) {
            setUnitPrice(String(goldPricePerUnit(latestGoldQuote, 'buyBack', nextUnit)))
          }
        }}
        placeholder={group === 'gold' ? t('tael') : t('share')}
      />
    </Field>
  )

  const calculatedValueField = (
    <div className="field">
      <span className="field-label">{t('Calculated value')}</span>
      <div className="computed-value num">
        {trackedValue !== null ? formatMoney(trackedValue, locale) : '—'}
      </div>
      {trackedGain !== null && trackedGainPercent !== null ? (
        <p className={`field-hint ${trackedGain >= 0 ? 'gain-up' : 'gain-down'}`}>
          {trackedGain >= 0
            ? t('Gain {amount} ({percent})', {
                amount: formatMoney(trackedGain, locale, { signed: true }),
                percent: formatPercent(trackedGainPercent, locale),
              })
            : t('Loss {amount} ({percent})', {
                amount: formatMoney(trackedGain, locale, { signed: true }),
                percent: formatPercent(trackedGainPercent, locale),
              })}
        </p>
      ) : null}
      {group === 'gold' ? (
        <p className="field-hint">{t('Gain/loss uses the shop buy-in price.')}</p>
      ) : null}
    </div>
  )

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)

    if (!name.trim()) {
      setError(t('Enter a name.'))
      return
    }

    let finalValue: number
    let quantityValue: number | undefined
    let unitPriceValue: number | undefined
    let buyPriceValue: number | undefined
    let buyTotalValue: number | undefined
    let finalSymbol: string | undefined

    if (track) {
      if (parsedQuantity === null || parsedQuantity <= 0) {
        setError(t('Enter a quantity greater than zero.'))
        return
      }
      if (parsedUnitPrice === null || parsedUnitPrice <= 0) {
        setError(t('Enter a current price greater than zero.'))
        return
      }
      if (group === 'gold') {
        if (buyTotal.trim()) {
          if (parsedBuyTotal === null || parsedBuyTotal <= 0) {
            setError(t('Enter a total amount greater than zero.'))
            return
          }
          buyTotalValue = parsedBuyTotal
          buyPriceValue = roundVnd(parsedBuyTotal / parsedQuantity)
        }
      } else {
        if (buyPrice.trim()) {
          if (parsedBuyPrice === null || parsedBuyPrice <= 0) {
            setError(t('Enter a buy price greater than zero.'))
            return
          }
          buyPriceValue = parsedBuyPrice
          buyTotalValue =
            asset?.buyTotal !== undefined &&
            asset.quantity === parsedQuantity &&
            asset.buyPrice === parsedBuyPrice
              ? asset.buyTotal
              : roundVnd(parsedBuyPrice * parsedQuantity)
        } else if (asset?.buyTotal !== undefined && asset.quantity === parsedQuantity) {
          buyTotalValue = asset.buyTotal
        }
      }
      finalValue = roundVnd(parsedQuantity * parsedUnitPrice)
      quantityValue = parsedQuantity
      unitPriceValue = parsedUnitPrice
      finalSymbol =
        group === 'gold'
          ? goldProductCode(symbol)
          : symbol.trim().toUpperCase() || undefined
    } else {
      const parsed = parseMoneyInput(value)
      if (parsed === null) {
        setError(t('Enter a value.'))
        return
      }
      finalValue = parsed
    }

    const shopBuyPrice = latestGoldQuote
      ? goldPricePerUnit(latestGoldQuote, 'buyBack', unit)
      : asset?.shopBuyPrice
    const shopSellPrice = latestGoldQuote
      ? goldPricePerUnit(latestGoldQuote, 'market', unit)
      : asset?.shopSellPrice

    setSaving(true)
    try {
      const now = new Date().toISOString()
      const record: Asset = {
        id: asset?.id ?? crypto.randomUUID(),
        name: name.trim(),
        group,
        value: finalValue,
        archived: asset?.archived ?? false,
        createdAt: asset?.createdAt ?? now,
        updatedAt: now,
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(group === 'stocks' && sector.trim() ? { sector: sector.trim() } : {}),
        ...(track
          ? {
              quantity: quantityValue,
              unit: unit.trim() || undefined,
              unitPrice: unitPriceValue,
              ...(buyPriceValue !== undefined ? { buyPrice: buyPriceValue } : {}),
              ...(buyTotalValue !== undefined ? { buyTotal: buyTotalValue } : {}),
              ...(shopBuyPrice !== undefined ? { shopBuyPrice } : {}),
              ...(shopSellPrice !== undefined ? { shopSellPrice } : {}),
              priceKind,
              symbol: finalSymbol,
            }
          : {}),
      }
      await db.assets.put(record)
      onSaved()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      title={t(asset ? 'Edit asset' : 'Add asset')}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button type="submit" form="asset-form" loading={saving}>
            {t('Save asset')}
          </Button>
        </>
      }
    >
      <form id="asset-form" className="form" onSubmit={submit}>
        <Field label={t('Name')} htmlFor="asset-name">
          <input
            id="asset-name"
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('e.g. Salary account, SJC gold, FPT shares')}
            autoFocus
          />
        </Field>

        <div className="form-grid">
          <Field label={t('Group')} htmlFor="asset-group">
            <select
              id="asset-group"
              className="input"
              value={group}
              onChange={(event) => changeGroup(event.target.value as AssetGroup)}
            >
              {ASSET_GROUPS.map((item) => (
                <option key={item} value={item}>
                  {t(GROUP_META[item].label)}
                </option>
              ))}
            </select>
          </Field>

          <Field label={t('Note')} htmlFor="asset-note" hint={t('Optional')}>
            <input
              id="asset-note"
              className="input"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={t('Optional note')}
            />
          </Field>
        </div>

        <label className="check">
          <input
            type="checkbox"
            checked={track}
            onChange={(event) => setTrack(event.target.checked)}
          />
          <span>
            <strong>{t('Track quantity and unit price')}</strong>
            <small>{t('Useful for stocks and gold; value updates when prices refresh.')}</small>
          </span>
        </label>

        {track ? (
          group === 'gold' ? (
            <>
              <div className="form-grid form-grid-3">
                {quantityField}
                {unitField}
                <Field
                  label={t('Gold type')}
                  htmlFor="asset-symbol"
                  hint={t('Choose the gold product you hold.')}
                >
                  <select
                    id="asset-symbol"
                    className="input"
                    value={goldProductCode(symbol)}
                    onChange={(event) => {
                      const code = event.target.value
                      setSymbol(code)
                      const quote = goldQuotes.find((item) => item.symbol === code)
                      if (quote) {
                        setUnitPrice(String(goldPricePerUnit(quote, 'buyBack', unit)))
                      }
                    }}
                  >
                    <optgroup label={t('Gold bars')}>
                      {GOLD_PRODUCTS.filter(
                        (product) => product.category === 'bar',
                      ).map((product) => (
                        <option key={product.code} value={product.code}>
                          {goldProductLabel(product.code, locale)}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label={t('Gold rings')}>
                      {GOLD_PRODUCTS.filter(
                        (product) => product.category === 'ring',
                      ).map((product) => (
                        <option key={product.code} value={product.code}>
                          {goldProductLabel(product.code, locale)}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </Field>
              </div>

              <div className="form-grid form-grid-3">
                <Field
                  label={t('Total amount paid')}
                  htmlFor="asset-buy-total"
                  hint={
                    <>
                      {t('Enter the total you paid, not the price per unit.')}
                      {costPerUnit !== null
                        ? ` ${t('Cost per {unit}: {amount}', {
                            unit: unit || t('tael'),
                            amount: formatMoney(costPerUnit, locale),
                          })}`
                        : ''}
                    </>
                  }
                >
                  <input
                    id="asset-buy-total"
                    className="input num"
                    inputMode="decimal"
                    value={buyTotal}
                    onChange={(event) => setBuyTotal(event.target.value)}
                    placeholder="124,930,000"
                  />
                </Field>
                <Field
                  label={t('Current price')}
                  htmlFor="asset-price"
                  hint={t('Price for 1 {unit}. Refresh updates it from the shop buy-in.', {
                    unit: unit || t('tael'),
                  })}
                >
                  <input
                    id="asset-price"
                    className="input num"
                    inputMode="decimal"
                    value={unitPrice}
                    onChange={(event) => setUnitPrice(event.target.value)}
                    placeholder="12,950,000"
                  />
                </Field>
                {calculatedValueField}
              </div>

              {latestGoldQuote ? (
                <div className="gold-quote">
                  <div className="gold-quote-row">
                    <span className="gold-quote-label">{t('Shop buy-in')}</span>
                    <strong className="num">
                      {formatMoney(quoteBuyPerTael ?? 0, locale)} / {t('tael')}
                    </strong>
                    <span className="muted">
                      ≈ {formatMoney(quoteBuyPerUnit ?? 0, locale)} / {unit || t('tael')}
                    </span>
                  </div>
                  <div className="gold-quote-row">
                    <span className="gold-quote-label">{t('Shop sell-out')}</span>
                    <strong className="num">
                      {formatMoney(quoteSellPerTael ?? 0, locale)} / {t('tael')}
                    </strong>
                    <span className="muted">
                      ≈ {formatMoney(quoteSellPerUnit ?? 0, locale)} / {unit || t('tael')}
                    </span>
                  </div>
                  <div className="gold-quote-actions">
                    <Button
                      size="sm"
                      variant="soft"
                      onClick={() => setUnitPrice(String(quoteBuyPerUnit ?? ''))}
                    >
                      {t('Use shop buy-in')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={fetchingQuote}
                      onClick={() => void refreshGoldQuote()}
                    >
                      {t('Fetch live gold price')}
                    </Button>
                    <span className="muted small">
                      {t('The feed quotes per tael; the app converts to your unit.')}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="gold-quote">
                  <p className="field-hint">
                    {t('No gold quote yet. Fetch the live price for this gold type.')}
                  </p>
                  <div className="gold-quote-actions">
                    <Button
                      size="sm"
                      variant="soft"
                      loading={fetchingQuote}
                      onClick={() => void refreshGoldQuote()}
                    >
                      {t('Fetch live gold price')}
                    </Button>
                  </div>
                </div>
              )}
              {quoteError ? (
                <p className="field-hint gain-down">
                  {t('Could not fetch gold prices. Try again.')}
                </p>
              ) : null}
            </>
          ) : (
            <>
              <div className="form-grid form-grid-3">
                {quantityField}
                {unitField}
                <Field
                  label={t('Current price')}
                  htmlFor="asset-price"
                  hint={t('Updated when you refresh prices.')}
                >
                  <input
                    id="asset-price"
                    className="input num"
                    inputMode="decimal"
                    value={unitPrice}
                    onChange={(event) => setUnitPrice(event.target.value)}
                    placeholder="88,500,000"
                  />
                </Field>
              </div>

              <div className="form-grid form-grid-3">
                <Field
                  label={t('Buy price')}
                  htmlFor="asset-buy-price"
                  hint={t('Optional. What you paid per unit.')}
                >
                  <input
                    id="asset-buy-price"
                    className="input num"
                    inputMode="decimal"
                    value={buyPrice}
                    onChange={(event) => setBuyPrice(event.target.value)}
                    placeholder="80,000,000"
                  />
                </Field>
                <Field
                  label={t('Symbol')}
                  htmlFor="asset-symbol"
                  hint={
                    priceKind
                      ? t('Used to fetch demo stock prices.')
                      : t('Only stocks and gold refresh prices.')
                  }
                >
                  <input
                    id="asset-symbol"
                    className="input"
                    value={symbol}
                    onChange={(event) => setSymbol(event.target.value.toUpperCase())}
                    placeholder="FPT"
                    disabled={!priceKind}
                  />
                </Field>
                {calculatedValueField}
              </div>
              {group === 'stocks' ? (
                <div className="form-grid form-grid-2">
                  <Field
                    label={t('Sector')}
                    htmlFor="asset-sector"
                    hint={t('Used for sector concentration analysis.')}
                  >
                    <input
                      id="asset-sector"
                      className="input"
                      value={sector}
                      onChange={(event) => setSector(event.target.value)}
                      placeholder={t('e.g. Banking, Technology')}
                    />
                  </Field>
                </div>
              ) : null}
            </>
          )
        ) : (
          <Field
            label={t('Value')}
            htmlFor="asset-value"
            hint={t('Current value in VND. You can type 1.5tr or 2,5 tỷ.')}
          >
            <input
              id="asset-value"
              className="input num"
              inputMode="decimal"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="100,000,000"
            />
          </Field>
        )}

        {!track && group === 'stocks' ? (
          <div className="form-grid form-grid-2">
            <Field
              label={t('Sector')}
              htmlFor="asset-sector"
              hint={t('Used for sector concentration analysis.')}
            >
              <input
                id="asset-sector"
                className="input"
                value={sector}
                onChange={(event) => setSector(event.target.value)}
                placeholder={t('e.g. Banking, Technology')}
              />
            </Field>
          </div>
        ) : null}

        {error && <p className="form-error">{error}</p>}
      </form>
    </Modal>
  )
}
