import { goldPricePerUnit, goldProductCode } from './gold'
import { roundVnd } from './money'
import type { Asset, PriceKind, Quote } from './types'

const STOCK_BASE: Record<string, number> = {
  FPT: 132_000,
  VCB: 92_000,
  VNM: 68_000,
  HPG: 27_500,
  MWG: 62_000,
  VIC: 45_000,
  VHM: 42_000,
  TCB: 26_000,
  ACB: 25_000,
  SSI: 34_000,
  GAS: 70_000,
  PLX: 41_000,
  SAB: 60_000,
  VJC: 105_000,
  REE: 65_000,
  GMD: 70_000,
  DGC: 110_000,
  MSN: 75_000,
  VPB: 19_000,
  CTG: 34_000,
}

const GOLD_BASE: Record<string, number> = {
  SJC: 88_500_000,
  DOJI: 88_200_000,
  PNJ: 88_000_000,
  XAU: 90_000_000,
}

const GOLD_SPREAD = 0.018
const BUCKET_MS = 5 * 60 * 1000

function hashString(input: string): number {
  let hash = 2166136261
  for (let index = 0; index < input.length; index++) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) / 4294967295
}

function baseFor(kind: PriceKind, symbol: string): number {
  if (kind === 'gold') return GOLD_BASE[symbol] ?? 88_000_000
  const known = STOCK_BASE[symbol]
  if (known !== undefined) return known
  return Math.round((10_000 + hashString(symbol) * 140_000) / 100) * 100
}

export function quoteId(kind: PriceKind, symbol: string): string {
  return `${kind}:${symbol}`
}

/**
 * Development/test-only deterministic quote. Production refreshes must use
 * live quote providers and never call this function.
 */
export function dummyQuote(kind: PriceKind, rawSymbol: string, at: Date = new Date()): Quote {
  const fallback = kind === 'gold' ? 'SJC' : 'FPT'
  const symbol = (rawSymbol.trim() || fallback).toUpperCase()
  const base = baseFor(kind, symbol)
  const bucket = Math.floor(at.getTime() / BUCKET_MS)
  const noise = hashString(`${kind}:${symbol}:${bucket}`) - 0.5
  const amplitude = kind === 'gold' ? 0.024 : 0.04
  const market = roundVnd(base * (1 + noise * amplitude))
  const buyBack = kind === 'gold' ? roundVnd(market * (1 - GOLD_SPREAD)) : market
  return {
    id: quoteId(kind, symbol),
    kind,
    symbol,
    market,
    buyBack,
    currency: 'VND',
    fetchedAt: at.toISOString(),
    source: 'dummy',
  }
}

/** Active assets whose value can be refreshed from live stock or gold quotes. */
export function priceableAssetsOf(assets: Asset[]): Asset[] {
  return assets.filter(
    (asset) =>
      !asset.archived &&
      asset.priceKind !== undefined &&
      asset.symbol !== undefined &&
      asset.symbol.trim().length > 0 &&
      (asset.quantity ?? 0) > 0,
  )
}

export interface RefreshAssetPricesOptions {
  assets: Asset[]
  fetchGoldQuotes: () => Promise<Map<string, Quote>>
  fetchStockQuote: (symbol: string) => Promise<Quote>
  applyQuote: (asset: Asset, quote: Quote) => Promise<void>
  goldLabel: (symbol: string | undefined) => string
  onError?: (kind: PriceKind, symbol: string, error: unknown) => void
}

export interface RefreshAssetPricesResult {
  updated: number
  failedSymbols: string[]
}

/**
 * Applies only live quotes. Failed fetches or writes are reported and leave the
 * corresponding asset unchanged.
 */
export async function refreshAssetPrices({
  assets,
  fetchGoldQuotes,
  fetchStockQuote,
  applyQuote,
  goldLabel,
  onError,
}: RefreshAssetPricesOptions): Promise<RefreshAssetPricesResult> {
  const goldAssets = assets.filter((asset) => asset.priceKind === 'gold')
  const stockAssets = assets.filter((asset) => asset.priceKind === 'stock')
  let goldQuotes: Map<string, Quote> | null = null

  if (goldAssets.length > 0) {
    try {
      goldQuotes = await fetchGoldQuotes()
    } catch (error) {
      onError?.('gold', 'all', error)
    }
  }

  let updated = 0
  const failedSymbols: string[] = []

  for (const asset of stockAssets) {
    const symbol = asset.symbol!
    try {
      const quote = await fetchStockQuote(symbol)
      await applyQuote(asset, quote)
      updated += 1
    } catch (error) {
      failedSymbols.push(symbol)
      onError?.('stock', symbol, error)
    }
  }

  for (const asset of goldAssets) {
    const label = goldLabel(asset.symbol)
    const quote = goldQuotes?.get(goldProductCode(asset.symbol))
    if (!quote) {
      failedSymbols.push(label)
      continue
    }
    try {
      await applyQuote(asset, quote)
      updated += 1
    } catch (error) {
      failedSymbols.push(label)
      onError?.('gold', label, error)
    }
  }

  return { updated, failedSymbols }
}

export function goldUnitPrice(quote: Quote, basis: 'buyBack' | 'market'): number {
  return basis === 'buyBack' ? quote.buyBack : quote.market
}

/** Unit price used for an asset, respecting the gold valuation basis. */
export function assetUnitPrice(
  asset: Pick<Asset, 'priceKind'> & { unit?: string },
  quote: Quote,
  basis: 'buyBack' | 'market',
): number {
  if (asset.priceKind === 'gold') {
    return goldPricePerUnit(quote, basis, asset.unit)
  }
  return quote.market
}

export function priceAsset(
  asset: Pick<Asset, 'quantity' | 'priceKind'> & { unit?: string },
  quote: Quote,
  basis: 'buyBack' | 'market',
): number {
  return roundVnd((asset.quantity ?? 0) * assetUnitPrice(asset, quote, basis))
}

export function goldBasisLabelKey(basis: 'buyBack' | 'market'): string {
  return basis === 'buyBack' ? 'Buy-back price' : 'Market price'
}
