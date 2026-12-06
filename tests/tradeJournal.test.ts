import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { AssetLedgerDB } from '../src/db/db'
import {
  deleteLatestStockTradeFill,
  recordStockTradeFill,
  TradeCashError,
  type RecordTradeFillInput,
} from '../src/db/tradeJournal'
import type { Asset } from '../src/domain/types'

const databases: AssetLedgerDB[] = []

function makeDatabase(): AssetLedgerDB {
  const database = new AssetLedgerDB(`trade-test-${crypto.randomUUID()}`)
  databases.push(database)
  return database
}

function stockAsset(overrides: Partial<Asset> = {}): Asset {
  return {
    id: 'stock-1',
    name: 'FPT',
    group: 'stocks',
    value: 10_000,
    quantity: 10,
    unit: 'share',
    unitPrice: 1_000,
    buyPrice: 1_000,
    buyTotal: 10_000,
    priceKind: 'stock',
    symbol: 'FPT',
    archived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function buyFill(overrides: Partial<RecordTradeFillInput> = {}) {
  return {
    symbol: 'FPT',
    date: '2026-01-02',
    side: 'buy' as const,
    quantity: 10,
    price: 1_000,
    fees: 0,
    taxes: 0,
    ...overrides,
  }
}

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.delete()))
})

describe('recordStockTradeFill', () => {
  it('creates a holding and applies purchase costs to weighted-average cost basis', async () => {
    const database = makeDatabase()
    const first = await recordStockTradeFill(
      buyFill({ fees: 100, sector: 'Technology' }),
      database,
    )
    const second = await recordStockTradeFill(
      buyFill({ date: '2026-01-03', price: 1_200, fees: 100 }),
      database,
    )

    const asset = (await database.assets.toArray())[0]
    expect(first.grossAmount).toBe(10_000)
    expect(second.assetId).toBe(asset?.id)
    expect(asset).toMatchObject({
      quantity: 20,
      buyTotal: 22_200,
      buyPrice: 1_110,
      unitPrice: 1_000,
      sector: 'Technology',
    })
    expect(await database.tradeFills.count()).toBe(2)
  })

  it('updates holdings and realizes profit using average cost on a sell', async () => {
    const database = makeDatabase()
    await database.assets.put(stockAsset({ sector: 'Technology' }))

    const fill = await recordStockTradeFill(
      {
        symbol: 'FPT',
        date: '2026-01-02',
        side: 'sell',
        quantity: 5,
        price: 1_500,
        fees: 10,
        taxes: 5,
      },
      database,
    )

    expect(fill.costBasisRemoved).toBe(5_000)
    expect(fill.realizedPnl).toBe(2_485)
    expect(await database.assets.get('stock-1')).toMatchObject({
      quantity: 5,
      buyTotal: 5_000,
      buyPrice: 1_000,
      value: 5_000,
      archived: false,
    })
  })

  it('rejects selling more shares than the tracked position', async () => {
    const database = makeDatabase()
    await database.assets.put(stockAsset())

    await expect(
      recordStockTradeFill(
        {
          symbol: 'FPT',
          date: '2026-01-02',
          side: 'sell',
          quantity: 11,
          price: 1_500,
          fees: 0,
          taxes: 0,
        },
        database,
      ),
    ).rejects.toMatchObject({ code: 'insufficient-quantity' })
    expect(await database.tradeFills.count()).toBe(0)
    expect(await database.assets.get('stock-1')).toMatchObject({ quantity: 10 })
  })

  it('requires a cost basis before a fill can update an existing holding', async () => {
    const database = makeDatabase()
    await database.assets.put(stockAsset({ buyPrice: undefined, buyTotal: undefined }))

    await expect(recordStockTradeFill(buyFill(), database)).rejects.toMatchObject({
      code: 'missing-cost-basis',
    })
    expect(await database.tradeFills.count()).toBe(0)
  })

  it('rejects duplicate active holdings for the same symbol', async () => {
    const database = makeDatabase()
    await database.assets.bulkPut([
      stockAsset({ id: 'stock-1' }),
      stockAsset({ id: 'stock-2', name: 'FPT second account' }),
    ])

    await expect(recordStockTradeFill(buyFill(), database)).rejects.toMatchObject({
      code: 'ambiguous-position',
    })
    expect(await database.tradeFills.count()).toBe(0)
  })

  it('rejects fills entered earlier than the latest recorded fill', async () => {
    const database = makeDatabase()
    await recordStockTradeFill(buyFill({ date: '2026-01-03' }), database)

    await expect(
      recordStockTradeFill(buyFill({ date: '2026-01-02' }), database),
    ).rejects.toMatchObject({ code: 'out-of-order' })
    expect(await database.tradeFills.count()).toBe(1)
  })

  it('undoes the latest buy and restores the previous quantity and cost basis', async () => {
    const database = makeDatabase()
    await database.assets.put(stockAsset())
    const fill = await recordStockTradeFill(
      buyFill({ quantity: 5, price: 2_000, date: '2026-01-02' }),
      database,
    )

    await deleteLatestStockTradeFill(fill.id, database)

    expect(await database.tradeFills.count()).toBe(0)
    expect(await database.assets.get('stock-1')).toMatchObject({
      quantity: 10,
      buyTotal: 10_000,
      buyPrice: 1_000,
      value: 10_000,
      archived: false,
    })
  })

  it('undoes the latest sell and restores the sold quantity and cost basis', async () => {
    const database = makeDatabase()
    await database.assets.put(stockAsset())
    const fill = await recordStockTradeFill(
      {
        symbol: 'FPT',
        date: '2026-01-02',
        side: 'sell',
        quantity: 5,
        price: 1_500,
        fees: 10,
        taxes: 5,
      },
      database,
    )

    await deleteLatestStockTradeFill(fill.id, database)

    expect(await database.assets.get('stock-1')).toMatchObject({
      quantity: 10,
      buyTotal: 10_000,
      buyPrice: 1_000,
      value: 10_000,
      archived: false,
    })
    expect(await database.tradeFills.count()).toBe(0)
  })

  it('allows undo only for the latest fill and only while its position snapshot matches', async () => {
    const database = makeDatabase()
    await database.assets.put(stockAsset())
    const first = await recordStockTradeFill(buyFill({ date: '2026-01-02' }), database)
    await recordStockTradeFill(buyFill({ date: '2026-01-03' }), database)

    await expect(deleteLatestStockTradeFill(first.id, database)).rejects.toMatchObject({
      code: 'not-latest-fill',
    })

    await database.assets.update('stock-1', { quantity: 99 })
    const latest = (await database.tradeFills.orderBy('createdAt').last())!
    await expect(deleteLatestStockTradeFill(latest.id, database)).rejects.toMatchObject({
      code: 'position-changed',
    })
    expect(await database.tradeFills.count()).toBe(2)
  })

  it('archives a holding when undoing its initial buy', async () => {
    const database = makeDatabase()
    const fill = await recordStockTradeFill(buyFill(), database)

    await deleteLatestStockTradeFill(fill.id, database)

    expect(await database.assets.get(fill.assetId)).toMatchObject({
      quantity: 0,
      buyTotal: 0,
      archived: true,
    })
  })

  it('deducts a confirmed buy from cash and restores it when the fill is undone', async () => {
    const database = makeDatabase()
    await database.assets.bulkPut([
      stockAsset(),
      {
        id: 'cash-1',
        name: 'Bank account',
        group: 'cash',
        value: 20_000,
        archived: false,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])

    const fill = await recordStockTradeFill(
      buyFill({ quantity: 2, fees: 100 }),
      database,
      { target: 'asset', assetId: 'cash-1', delta: -2_100 },
    )

    expect(fill).toMatchObject({ cashAssetId: 'cash-1', cashDelta: -2_100 })
    expect(await database.assets.get('cash-1')).toMatchObject({ value: 17_900 })

    await deleteLatestStockTradeFill(fill.id, database)
    expect(await database.assets.get('cash-1')).toMatchObject({ value: 20_000 })
  })

  it('creates sale-proceeds cash and reverses it when the fill is undone', async () => {
    const database = makeDatabase()
    await database.assets.put(stockAsset())

    const fill = await recordStockTradeFill(
      {
        symbol: 'FPT',
        date: '2026-01-02',
        side: 'sell',
        quantity: 5,
        price: 1_500,
        fees: 10,
        taxes: 5,
      },
      database,
      { target: 'sale-proceeds', delta: 7_485 },
    )
    const proceeds = await database.assets.get(fill.cashAssetId!)

    expect(fill.cashDelta).toBe(7_485)
    expect(proceeds).toMatchObject({
      name: 'Tiền bán cổ phiếu',
      group: 'cash',
      value: 7_485,
    })

    await deleteLatestStockTradeFill(fill.id, database)
    expect(await database.assets.get(proceeds!.id)).toMatchObject({ value: 0 })
  })

  it('rejects a missing cash source without partially recording a fill', async () => {
    const database = makeDatabase()

    await expect(
      recordStockTradeFill(buyFill(), database, {
        target: 'asset',
        assetId: 'missing-cash',
        delta: -10_000,
      }),
    ).rejects.toBeInstanceOf(TradeCashError)

    expect(await database.assets.count()).toBe(0)
    expect(await database.tradeFills.count()).toBe(0)
  })
})
