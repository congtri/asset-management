import { roundVnd } from './money'
import type { Asset, StockTradeFill } from './types'

/** Latest known market price for each open stock symbol. */
export function stockMarketPrices(assets: Asset[]): Map<string, number> {
  const prices = new Map<string, number>()
  const active = assets
    .filter(
      (asset) =>
        !asset.archived && asset.group === 'stocks' && (asset.quantity ?? 0) > 0,
    )
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
  for (const asset of active) {
    const symbol = asset.symbol?.trim().toUpperCase()
    if (!symbol || prices.has(symbol)) continue
    const price =
      asset.unitPrice ??
      (asset.quantity !== undefined && asset.quantity > 0
        ? roundVnd(asset.value / asset.quantity)
        : undefined)
    if (price !== undefined && Number.isFinite(price) && price > 0) {
      prices.set(symbol, price)
    }
  }
  return prices
}

/** Estimated P&L of a buy fill if valued at the current market price. */
export function provisionalPnlOf(
  fill: Pick<StockTradeFill, 'side' | 'quantity' | 'grossAmount' | 'fees' | 'taxes'>,
  marketPrice: number | undefined,
): number | null {
  if (fill.side !== 'buy' || marketPrice === undefined || !Number.isFinite(marketPrice)) {
    return null
  }
  return Math.round(
    marketPrice * fill.quantity - fill.grossAmount - fill.fees - fill.taxes,
  )
}
