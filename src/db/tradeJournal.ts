import { isValidIsoDate } from '../domain/periods'
import { roundVnd } from '../domain/money'
import type { Asset, StockTradeFill, TradeSide } from '../domain/types'
import { db, type AssetLedgerDB } from './db'

export type TradeFillErrorCode =
  | 'invalid-symbol'
  | 'invalid-fill'
  | 'invalid-date'
  | 'out-of-order'
  | 'fill-not-found'
  | 'not-latest-fill'
  | 'position-changed'
  | 'position-not-found'
  | 'ambiguous-position'
  | 'untracked-position'
  | 'missing-cost-basis'
  | 'insufficient-quantity'

export class TradeFillError extends Error {
  readonly code: TradeFillErrorCode

  constructor(code: TradeFillErrorCode) {
    super(code)
    this.name = 'TradeFillError'
    this.code = code
  }
}

export class TradeCashError extends Error {
  readonly code = 'cash-asset-missing' as const

  constructor() {
    super('The selected money source no longer exists.')
    this.name = 'TradeCashError'
  }
}

export type TradeCashMovement =
  | { target: 'external' }
  | { target: 'sale-proceeds'; delta: number }
  | { target: 'asset'; assetId: string; delta: number }

const SALE_PROCEEDS_ASSET = {
  name: 'Tiền bán cổ phiếu',
  note: 'Tự động từ nhật ký giao dịch',
} as const

export interface RecordTradeFillInput {
  symbol: string
  date: string
  side: TradeSide
  quantity: number
  price: number
  fees: number
  taxes: number
  plannedPrice?: number
  sector?: string
  note?: string
}

function isSafePositiveAmount(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0
}

function isSafeNonNegativeAmount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0
}

function quantityAfter(value: number): number {
  return Number(value.toFixed(8))
}

function costBasisOf(asset: Asset): number | null {
  if (asset.buyTotal !== undefined && isSafeNonNegativeAmount(asset.buyTotal)) {
    return asset.buyTotal
  }
  if (asset.buyPrice !== undefined && asset.quantity !== undefined) {
    const total = roundVnd(asset.buyPrice * asset.quantity)
    return isSafeNonNegativeAmount(total) ? total : null
  }
  return null
}

export async function recordStockTradeFill(
  input: RecordTradeFillInput,
  database: AssetLedgerDB = db,
  cashMovement: TradeCashMovement = { target: 'external' },
): Promise<StockTradeFill> {
  const symbol = input.symbol.trim().toUpperCase()
  if (!/^[A-Z0-9.-]{1,20}$/.test(symbol)) {
    throw new TradeFillError('invalid-symbol')
  }
  if (input.side !== 'buy' && input.side !== 'sell') {
    throw new TradeFillError('invalid-fill')
  }
  if (!isValidIsoDate(input.date)) throw new TradeFillError('invalid-date')
  if (
    !Number.isSafeInteger(input.quantity) ||
    input.quantity <= 0 ||
    !isSafePositiveAmount(input.price) ||
    !isSafeNonNegativeAmount(input.fees) ||
    !isSafeNonNegativeAmount(input.taxes) ||
    (input.plannedPrice !== undefined && !isSafePositiveAmount(input.plannedPrice))
  ) {
    throw new TradeFillError('invalid-fill')
  }

  const grossAmount = input.quantity * input.price
  if (!Number.isSafeInteger(grossAmount)) throw new TradeFillError('invalid-fill')
  if (
    cashMovement.target !== 'external' &&
    !Number.isSafeInteger(cashMovement.delta)
  ) {
    throw new TradeFillError('invalid-fill')
  }

  return database.transaction('rw', database.assets, database.tradeFills, async () => {
    const [allAssets, symbolFills] = await Promise.all([
      database.assets.toArray(),
      database.tradeFills.where('symbol').equals(symbol).toArray(),
    ])
    const activeAssets = allAssets.filter(
      (asset) =>
        asset.group === 'stocks' &&
        !asset.archived &&
        asset.symbol?.trim().toUpperCase() === symbol,
    )
    if (activeAssets.length > 1) throw new TradeFillError('ambiguous-position')

    const latestFillDate = symbolFills.reduce(
      (latest, fill) => (fill.date > latest ? fill.date : latest),
      '',
    )
    if (latestFillDate && input.date < latestFillDate) {
      throw new TradeFillError('out-of-order')
    }
    const latestCreatedAt = symbolFills.reduce(
      (latest, fill) => (fill.createdAt > latest ? fill.createdAt : latest),
      '',
    )

    let asset = activeAssets[0]
    if (input.side === 'sell' && !asset) {
      throw new TradeFillError('position-not-found')
    }
    if (
      asset &&
      (asset.quantity === undefined || !Number.isFinite(asset.quantity) || asset.quantity <= 0)
    ) {
      throw new TradeFillError('untracked-position')
    }

    const latestCreatedAtMs = Date.parse(latestCreatedAt)
    const now = new Date(
      Math.max(Date.now(), Number.isFinite(latestCreatedAtMs) ? latestCreatedAtMs + 1 : 0),
    ).toISOString()
    let costBasisRemoved: number | undefined
    let realizedPnl: number | undefined

    if (input.side === 'buy') {
      const currentQuantity = asset?.quantity ?? 0
      const currentCost = asset ? costBasisOf(asset) : 0
      if (currentCost === null) throw new TradeFillError('missing-cost-basis')

      const purchaseCost = grossAmount + input.fees + input.taxes
      const nextCost = currentCost + purchaseCost
      const nextQuantity = quantityAfter(currentQuantity + input.quantity)
      const unitPrice = asset?.unitPrice ?? input.price
      const nextValue = roundVnd(nextQuantity * unitPrice)
      if (
        !Number.isSafeInteger(purchaseCost) ||
        !isSafeNonNegativeAmount(nextCost) ||
        !Number.isFinite(nextQuantity) ||
        !isSafePositiveAmount(unitPrice) ||
        !isSafeNonNegativeAmount(nextValue)
      ) {
        throw new TradeFillError('invalid-fill')
      }

      if (!asset) {
        asset = {
          id: crypto.randomUUID(),
          name: symbol,
          group: 'stocks',
          value: nextValue,
          quantity: nextQuantity,
          unit: 'share',
          unitPrice,
          buyTotal: nextCost,
          buyPrice: roundVnd(nextCost / nextQuantity),
          priceKind: 'stock',
          symbol,
          archived: false,
          createdAt: now,
          updatedAt: now,
          ...(input.sector?.trim() ? { sector: input.sector.trim() } : {}),
        }
      } else {
        asset = {
          ...asset,
          quantity: nextQuantity,
          unitPrice,
          value: nextValue,
          buyTotal: nextCost,
          buyPrice: roundVnd(nextCost / nextQuantity),
          updatedAt: now,
          ...(input.sector?.trim() ? { sector: input.sector.trim() } : {}),
        }
      }
    } else {
      if (!asset || asset.quantity === undefined) {
        throw new TradeFillError('position-not-found')
      }
      if (input.quantity > asset.quantity) {
        throw new TradeFillError('insufficient-quantity')
      }
      const currentCost = costBasisOf(asset)
      if (currentCost === null) throw new TradeFillError('missing-cost-basis')

      const isFullySold = input.quantity === asset.quantity
      costBasisRemoved = isFullySold
        ? currentCost
        : roundVnd((currentCost * input.quantity) / asset.quantity)
      realizedPnl = grossAmount - input.fees - input.taxes - costBasisRemoved
      const nextQuantity = quantityAfter(asset.quantity - input.quantity)
      const nextCost = currentCost - costBasisRemoved
      const unitPrice = asset.unitPrice ?? input.price
      const nextValue = roundVnd(nextQuantity * unitPrice)
      if (
        !Number.isSafeInteger(costBasisRemoved) ||
        !Number.isSafeInteger(realizedPnl) ||
        !isSafeNonNegativeAmount(nextCost) ||
        !Number.isFinite(nextQuantity) ||
        !isSafePositiveAmount(unitPrice) ||
        !isSafeNonNegativeAmount(nextValue)
      ) {
        throw new TradeFillError('invalid-fill')
      }

      asset = {
        ...asset,
        quantity: nextQuantity,
        unitPrice,
        value: nextValue,
        buyTotal: nextCost,
        buyPrice: nextQuantity > 0 ? roundVnd(nextCost / nextQuantity) : 0,
        archived: nextQuantity === 0,
        updatedAt: now,
        ...(input.sector?.trim() ? { sector: input.sector.trim() } : {}),
      }
    }

    let cashAssetId: string | undefined
    let cashDelta: number | undefined
    if (cashMovement.target === 'sale-proceeds' && cashMovement.delta !== 0) {
      let saleAsset = allAssets.find(
        (candidate) =>
          candidate.group === 'cash' && candidate.name === SALE_PROCEEDS_ASSET.name,
      )
      if (!saleAsset) {
        saleAsset = {
          id: crypto.randomUUID(),
          name: SALE_PROCEEDS_ASSET.name,
          group: 'cash',
          value: 0,
          note: SALE_PROCEEDS_ASSET.note,
          archived: false,
          createdAt: now,
          updatedAt: now,
        }
      }
      const nextValue = saleAsset.value + cashMovement.delta
      if (!Number.isFinite(nextValue)) throw new TradeFillError('invalid-fill')
      saleAsset = {
        ...saleAsset,
        value: nextValue,
        updatedAt: now,
      }
      await database.assets.put(saleAsset)
      cashAssetId = saleAsset.id
      cashDelta = cashMovement.delta
    } else if (cashMovement.target === 'asset' && cashMovement.delta !== 0) {
      const source = allAssets.find((candidate) => candidate.id === cashMovement.assetId)
      if (
        !source ||
        source.archived ||
        (source.group !== 'cash' && source.group !== 'savings')
      ) {
        throw new TradeCashError()
      }
      const nextValue = source.value + cashMovement.delta
      if (!Number.isFinite(nextValue)) throw new TradeFillError('invalid-fill')
      const updatedSource = {
        ...source,
        value: nextValue,
        updatedAt: now,
      }
      await database.assets.put(updatedSource)
      cashAssetId = source.id
      cashDelta = cashMovement.delta
    }

    const fill: StockTradeFill = {
      id: crypto.randomUUID(),
      assetId: asset.id,
      symbol,
      date: input.date,
      side: input.side,
      quantity: input.quantity,
      price: input.price,
      grossAmount,
      fees: input.fees,
      taxes: input.taxes,
      createdAt: now,
      ...(input.plannedPrice !== undefined ? { plannedPrice: input.plannedPrice } : {}),
      ...(asset.sector ? { sector: asset.sector } : {}),
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      positionQuantityAfter: asset.quantity ?? 0,
      positionCostAfter: asset.buyTotal ?? 0,
      ...(cashAssetId !== undefined && cashDelta !== undefined ? { cashAssetId, cashDelta } : {}),
      ...(costBasisRemoved !== undefined ? { costBasisRemoved } : {}),
      ...(realizedPnl !== undefined ? { realizedPnl } : {}),
    }

    await database.assets.put(asset)
    await database.tradeFills.add(fill)
    return fill
  })
}

export async function deleteLatestStockTradeFill(
  fillId: string,
  database: AssetLedgerDB = db,
): Promise<void> {
  await database.transaction('rw', database.assets, database.tradeFills, async () => {
    const fill = await database.tradeFills.get(fillId)
    if (!fill) throw new TradeFillError('fill-not-found')

    const symbolFills = await database.tradeFills.where('symbol').equals(fill.symbol).toArray()
    const latestFill = symbolFills.sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.createdAt.localeCompare(a.createdAt) ||
        b.id.localeCompare(a.id),
    )[0]
    if (latestFill?.id !== fill.id) throw new TradeFillError('not-latest-fill')

    const asset = await database.assets.get(fill.assetId)
    const currentQuantity = asset?.quantity
    const currentCost = asset ? costBasisOf(asset) : null
    if (
      !asset ||
      asset.group !== 'stocks' ||
      currentQuantity === undefined ||
      currentCost === null ||
      currentQuantity !== fill.positionQuantityAfter ||
      currentCost !== fill.positionCostAfter
    ) {
      throw new TradeFillError('position-changed')
    }

    const costDelta =
      fill.side === 'buy'
        ? fill.grossAmount + fill.fees + fill.taxes
        : fill.costBasisRemoved
    if (costDelta === undefined) throw new TradeFillError('invalid-fill')

    const restoredQuantity = quantityAfter(
      fill.side === 'buy'
        ? currentQuantity - fill.quantity
        : currentQuantity + fill.quantity,
    )
    const restoredCost =
      fill.side === 'buy' ? currentCost - costDelta : currentCost + costDelta
    const unitPrice = asset.unitPrice ?? fill.price
    const restoredValue = roundVnd(restoredQuantity * unitPrice)
    if (
      !Number.isFinite(restoredQuantity) ||
      restoredQuantity < 0 ||
      !isSafeNonNegativeAmount(restoredCost) ||
      !isSafePositiveAmount(unitPrice) ||
      !isSafeNonNegativeAmount(restoredValue)
    ) {
      throw new TradeFillError('position-changed')
    }

    if ((fill.cashAssetId === undefined) !== (fill.cashDelta === undefined)) {
      throw new TradeCashError()
    }
    if (fill.cashAssetId && fill.cashDelta !== undefined) {
      const cashAsset = await database.assets.get(fill.cashAssetId)
      if (
        !cashAsset ||
        (cashAsset.group !== 'cash' && cashAsset.group !== 'savings')
      ) {
        throw new TradeCashError()
      }
      const restoredCashValue = cashAsset.value - fill.cashDelta
      if (!Number.isFinite(restoredCashValue)) {
        throw new TradeFillError('invalid-fill')
      }
      await database.assets.put({
        ...cashAsset,
        value: restoredCashValue,
        updatedAt: new Date().toISOString(),
      })
    }

    await database.assets.put({
      ...asset,
      quantity: restoredQuantity,
      unitPrice,
      value: restoredValue,
      buyTotal: restoredCost,
      buyPrice: restoredQuantity > 0 ? roundVnd(restoredCost / restoredQuantity) : 0,
      archived: restoredQuantity === 0,
      updatedAt: new Date().toISOString(),
    })
    await database.tradeFills.delete(fill.id)
  })
}
