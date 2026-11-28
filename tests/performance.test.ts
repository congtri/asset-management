import { describe, expect, it } from 'vitest'
import { gainLossOf } from '../src/domain/performance'

describe('gainLossOf', () => {
  it('compares the current value with quantity times buy price', () => {
    expect(
      gainLossOf({ quantity: 2, buyPrice: 100_000_000, value: 262_000_000 }),
    ).toEqual({
      cost: 200_000_000,
      current: 262_000_000,
      delta: 62_000_000,
      percent: 0.31,
    })
  })

  it('reports a loss with a negative delta', () => {
    const result = gainLossOf({ quantity: 100, buyPrice: 30_000, value: 2_500_000 })
    expect(result).not.toBeNull()
    expect(result?.cost).toBe(3_000_000)
    expect(result?.delta).toBe(-500_000)
    expect(result?.percent).toBeCloseTo(-1 / 6)
  })

  it('rounds the total cost to whole VND', () => {
    expect(
      gainLossOf({ quantity: 1.5, buyPrice: 88_333_333, value: 150_000_000 })?.cost,
    ).toBe(132_500_000)
  })

  it('uses an exact total paid instead of multiplying a per-unit price', () => {
    const result = gainLossOf({
      quantity: 8,
      buyTotal: 124_930_000,
      value: 103_600_000,
    })
    expect(result).toEqual({
      cost: 124_930_000,
      current: 103_600_000,
      delta: -21_330_000,
      percent: -21_330_000 / 124_930_000,
    })
  })

  it('accepts the shop buy-in value as the current value', () => {
    const result = gainLossOf(
      { quantity: 8, buyTotal: 124_930_000, value: 103_600_000 },
      103_600_000,
    )
    expect(result?.current).toBe(103_600_000)
    expect(result?.delta).toBe(-21_330_000)
  })

  it('returns null without a buy price', () => {
    expect(gainLossOf({ quantity: 2, value: 262_000_000 })).toBeNull()
  })

  it('returns null without a quantity', () => {
    expect(gainLossOf({ buyPrice: 100_000_000, value: 262_000_000 })).toBeNull()
  })

  it('returns null for a zero or negative cost basis', () => {
    expect(gainLossOf({ quantity: 2, buyPrice: 0, value: 262_000_000 })).toBeNull()
    expect(gainLossOf({ quantity: 0, buyPrice: 100_000_000, value: 262_000_000 })).toBeNull()
  })
})
