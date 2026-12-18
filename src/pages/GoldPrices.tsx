import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Money } from '../components/Money'
import { useToast } from '../components/toast'
import { Button, Card, InlineNotice, PageHeader, Segmented } from '../components/ui'
import { db } from '../db/db'
import { fetchGoldQuotes, GOLD_PRODUCTS, goldPricePerUnit, goldProductLabel } from '../domain/gold'
import { formatMoney, formatPercent } from '../domain/money'
import { formatDateTime } from '../domain/periods'
import type { Quote } from '../domain/types'
import { useI18n } from '../i18n'

type GoldUnit = 'tael' | 'chi' | 'gram'

const UNIT_NAMES: Record<GoldUnit, string> = {
  tael: 'tael',
  chi: 'chỉ',
  gram: 'gram',
}

export function GoldPricesPage() {
  const { t, locale } = useI18n()
  const { showToast } = useToast()
  const cachedQuotes = useLiveQuery(
    () => db.quotes.where('kind').equals('gold').toArray(),
    [],
    [],
  )
  const [unit, setUnit] = useState<GoldUnit>('tael')
  const [liveQuotes, setLiveQuotes] = useState<Quote[]>([])
  const [refreshing, setRefreshing] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const refreshInFlight = useRef(false)

  const quotesByCode = useMemo(() => {
    const quotes = new Map<string, Quote>()
    for (const quote of cachedQuotes ?? []) quotes.set(quote.symbol, quote)
    for (const quote of liveQuotes) {
      const existing = quotes.get(quote.symbol)
      if (!existing || quote.fetchedAt >= existing.fetchedAt) {
        quotes.set(quote.symbol, quote)
      }
    }
    return quotes
  }, [cachedQuotes, liveQuotes])

  useEffect(() => {
    if ((cachedQuotes ?? []).length > 0) setLoadError(null)
  }, [cachedQuotes])

  const latestQuote = useMemo(
    () => [...quotesByCode.values()].sort((a, b) => b.fetchedAt.localeCompare(a.fetchedAt))[0],
    [quotesByCode],
  )

  const refresh = async () => {
    if (refreshInFlight.current) return
    refreshInFlight.current = true
    setRefreshing(true)
    try {
      let fresh: Map<string, Quote>
      try {
        fresh = await fetchGoldQuotes()
      } catch (error) {
        console.warn('Could not refresh live gold prices', error)
        const saved = await db.quotes.where('kind').equals('gold').toArray()
        setLoadError(saved.length > 0 ? 'Using saved prices.' : 'Could not load gold prices.')
        return
      }

      const quotes = [...fresh.values()]
      setLiveQuotes(quotes)
      setLoadError(null)
      try {
        await db.quotes.bulkPut(quotes)
      } catch (error) {
        console.error('Could not cache live gold prices for offline use', error)
        showToast(t('Could not cache live gold prices for offline use.'), 'error')
      }
    } finally {
      refreshInFlight.current = false
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  const products = [
    { category: 'bar', title: t('Gold bars') },
    { category: 'ring', title: t('Gold rings') },
  ] as const

  return (
    <>
      <PageHeader
        title={t('Gold prices')}
        subtitle={t('Buy and sell prices for gold bars and rings, converted by weight.')}
        actions={
          <Button icon="refresh" onClick={() => void refresh()} loading={refreshing}>
            {t('Refresh prices')}
          </Button>
        }
      />

      <Card
        title={t('Unit')}
        subtitle={t('Buy and sell prices for gold bars and rings, converted by weight.')}
      >
        <Segmented
          value={unit}
          options={(['tael', 'chi', 'gram'] as const).map((value) => ({
            value,
            label: t(UNIT_NAMES[value]),
          }))}
          onChange={setUnit}
          ariaLabel={t('Unit')}
          fullWidth
        />
        <p className="gold-price-updated">
          {latestQuote
            ? `${t('Updated at')} ${formatDateTime(latestQuote.fetchedAt, locale)}`
            : `${t('Updated at')} ${t('Never')}`}
        </p>
        {loadError && (
          <InlineNotice tone={quotesByCode.size > 0 ? 'warning' : 'danger'}>
            {t(loadError)}
          </InlineNotice>
        )}
      </Card>

      {refreshing && quotesByCode.size === 0 ? (
        <Card>
          <p className="muted">{t('Loading gold prices…')}</p>
        </Card>
      ) : (
        products.map(({ category, title }) => {
          const items = GOLD_PRODUCTS.filter((product) => product.category === category)
          const available = items.filter((product) => quotesByCode.has(product.code))

          return (
            <Card key={category} title={title} className="gold-price-card">
              {available.length === 0 ? (
                <p className="muted">{t('No gold quotes available.')}</p>
              ) : (
                <ul className="gold-price-list">
                  {available.map((product) => {
                    const quote = quotesByCode.get(product.code)!
                    const buy = goldPricePerUnit(quote, 'buyBack', unit)
                    const sell = goldPricePerUnit(quote, 'market', unit)
                    const spread = sell - buy
                    const spreadPercent = buy > 0 ? spread / buy : 0

                    return (
                      <li className="gold-price-row" key={product.code}>
                        <div className="gold-price-product">
                          <strong>{goldProductLabel(product.code, locale)}</strong>
                          <span className="muted small">
                            {t('Spread')} {formatMoney(spread, locale)} (
                            {formatPercent(spreadPercent, locale)})
                          </span>
                        </div>
                        <div className="gold-price-values">
                          <div>
                            <span className="muted">{t('Buy')}</span>
                            <Money value={buy} className="pos" />
                          </div>
                          <div>
                            <span className="muted">{t('Sell')}</span>
                            <Money value={sell} />
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>
          )
        })
      )}

      <p className="page-note">{t('Reference prices from vang.today.')}</p>
    </>
  )
}
