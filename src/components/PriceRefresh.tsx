import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { db } from '../db/db'
import { fetchGoldQuotes, goldPricePerUnit, goldProductLabel } from '../domain/gold'
import { assetUnitPrice, priceAsset, priceableAssetsOf, refreshAssetPrices } from '../domain/prices'
import { fetchStockQuote } from '../domain/stock'
import type { Asset, Quote } from '../domain/types'
import { useI18n } from '../i18n'
import { useToast } from './toast'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchStockQuoteWithRetry(symbol: string): Promise<Quote> {
  try {
    return await fetchStockQuote(symbol)
  } catch {
    await sleep(700)
    return fetchStockQuote(symbol)
  }
}

export interface PriceRefreshOptions {
  /** Also fetch and cache every gold product quote, even without gold holdings. */
  includeGoldQuotes?: boolean
}

interface PriceRefreshValue {
  refreshing: boolean
  refreshPrices: (options?: PriceRefreshOptions) => Promise<void>
}

const PriceRefreshContext = createContext<PriceRefreshValue | null>(null)

export function PriceRefreshProvider({ children }: { children: ReactNode }) {
  const { t, locale } = useI18n()
  const { showToast } = useToast()
  const [refreshing, setRefreshing] = useState(false)
  const inFlight = useRef<Promise<void> | null>(null)

  const runRefresh = useCallback(
    async (includeGoldQuotes: boolean) => {
      const assets = await db.assets.toArray()
      const priceable = priceableAssetsOf(assets)

      let goldQuotes: Map<string, Quote> | null = null
      let goldQuoteError = false
      if (includeGoldQuotes) {
        try {
          goldQuotes = await fetchGoldQuotes()
          await db.quotes.bulkPut([...goldQuotes.values()])
        } catch (error) {
          goldQuoteError = true
          console.warn('Could not refresh live gold prices', error)
        }
      }

      if (priceable.length === 0) {
        if (includeGoldQuotes) {
          if (goldQuoteError) {
            showToast(t('Could not fetch gold prices. Try again.'), 'error')
          }
          return
        }
        showToast(t('No priced assets to refresh. Add a symbol to a stock or gold asset.'), 'info')
        return
      }

      // Gold is always valued at the shop buy-in price: the amount received on sale.
      const basis = 'buyBack' as const
      const now = new Date()
      const applyQuote = async (asset: Asset, quote: Quote) => {
        await db.quotes.put(quote)
        await db.assets.update(asset.id, {
          unitPrice: assetUnitPrice(asset, quote, basis),
          value: priceAsset(asset, quote, basis),
          ...(asset.priceKind === 'gold'
            ? {
                shopBuyPrice: goldPricePerUnit(quote, 'buyBack', asset.unit),
                shopSellPrice: goldPricePerUnit(quote, 'market', asset.unit),
              }
            : {}),
          updatedAt: now.toISOString(),
        })
      }

      let stockRequestIndex = 0
      const { updated, failedSymbols } = await refreshAssetPrices({
        assets: priceable,
        fetchGoldQuotes: async () => goldQuotes ?? fetchGoldQuotes(),
        fetchStockQuote: async (symbol) => {
          if (stockRequestIndex > 0) await sleep(500)
          stockRequestIndex += 1
          return fetchStockQuoteWithRetry(symbol)
        },
        applyQuote,
        goldLabel: (symbol) => goldProductLabel(symbol, locale),
        onError: (kind, symbol, error) =>
          console.warn(`Live ${kind} price unavailable for ${symbol}`, error),
      })

      showToast(
        failedSymbols.length > 0
          ? updated > 0
            ? t(
                'Updated {count} prices. Could not update prices for {symbols}. Current prices were kept.',
                { count: updated, symbols: failedSymbols.join(', ') },
              )
            : t('Could not update prices for {symbols}. Current prices were kept.', {
                symbols: failedSymbols.join(', '),
              })
          : t('Updated {count} prices', { count: updated }),
        failedSymbols.length > 0 ? 'error' : 'success',
      )
    },
    [locale, showToast, t],
  )

  const refreshPrices = useCallback(
    (options: PriceRefreshOptions = {}): Promise<void> => {
      if (inFlight.current) return inFlight.current
      setRefreshing(true)
      const task = runRefresh(options.includeGoldQuotes ?? false)
        .catch((error) => {
          console.error('Failed to refresh asset prices', error)
          showToast(t('Could not update prices. Try again.'), 'error')
        })
        .finally(() => {
          inFlight.current = null
          setRefreshing(false)
        })
      inFlight.current = task
      return task
    },
    [runRefresh, showToast, t],
  )

  const value = useMemo(
    () => ({ refreshing, refreshPrices }),
    [refreshing, refreshPrices],
  )

  return (
    <PriceRefreshContext.Provider value={value}>{children}</PriceRefreshContext.Provider>
  )
}

export function usePriceRefresh(): PriceRefreshValue {
  const value = useContext(PriceRefreshContext)
  if (!value) throw new Error('usePriceRefresh must be used inside PriceRefreshProvider')
  return value
}
