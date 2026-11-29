import { roundVnd } from './money'
import type { Asset } from './types'

export interface GainLoss {
  /** What the holding cost in total, in whole VND. */
  cost: number
  /** Current total value, in whole VND. */
  current: number
  /** Current value minus cost. Positive means a gain. */
  delta: number
  /** Gain or loss as a fraction of cost, for example 0.31 for +31%. */
  percent: number
}

/**
 * Compares an asset's current value with what was paid. `buyTotal` is the
 * exact total spent, which avoids treating a total such as 124,930,000 for
 * 8 chỉ as a per-unit price. Falls back to `buyPrice × quantity` for older
 * records. `currentValue` lets gold use the shop buy-in price, the amount you
 * would actually receive if you sold, instead of the valuation basis.
 */
export function gainLossOf(
  asset: Pick<Asset, 'quantity' | 'buyPrice' | 'buyTotal' | 'value'>,
  currentValue?: number,
): GainLoss | null {
  const quantity = asset.quantity ?? 0
  const buyPrice = asset.buyPrice ?? 0
  if (!Number.isFinite(quantity) || !Number.isFinite(buyPrice)) return null
  if (quantity <= 0) return null

  const total = asset.buyTotal
  const cost =
    total !== undefined && Number.isFinite(total) && total > 0
      ? roundVnd(total)
      : roundVnd(quantity * buyPrice)
  if (cost <= 0) return null

  const current =
    currentValue !== undefined && Number.isFinite(currentValue)
      ? roundVnd(currentValue)
      : roundVnd(asset.value)
  const delta = current - cost
  return {
    cost,
    current,
    delta,
    percent: delta / cost,
  }
}

/**
 * The value you would actually receive if you sold the asset now. Gold uses
 * the shop buy-in price; everything else returns undefined so callers keep
 * using the asset's recorded value.
 */
export function realisableValue(
  asset: Pick<Asset, 'priceKind' | 'quantity' | 'shopBuyPrice'>,
): number | undefined {
  if (
    asset.priceKind === 'gold' &&
    asset.shopBuyPrice !== undefined &&
    asset.quantity !== undefined
  ) {
    return roundVnd(asset.quantity * asset.shopBuyPrice)
  }
  return undefined
}

export type GainSummary = GainLoss

type GainAsset = Pick<
  Asset,
  'quantity' | 'buyPrice' | 'buyTotal' | 'value' | 'priceKind' | 'shopBuyPrice'
>

/**
 * Adds up the gain or loss of several holdings. Gold is valued at the shop
 * buy-in price, matching the per-asset calculation. Holdings without a cost
 * basis are skipped, so a section with no comparable assets returns null.
 */
export function totalGainLoss(assets: GainAsset[]): GainSummary | null {
  let cost = 0
  let current = 0
  let counted = 0

  for (const asset of assets) {
    const gain = gainLossOf(asset, realisableValue(asset))
    if (!gain) continue
    cost += gain.cost
    current += gain.current
    counted += 1
  }

  if (counted === 0 || cost <= 0) return null
  const delta = current - cost
  return { cost, current, delta, percent: delta / cost }
}
