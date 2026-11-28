import { describe, expect, it } from 'vitest'
import {
  DEFAULT_INPUTS,
  breakEven,
  buildHeatmap,
  buildLockTables,
  buildModel,
  buildScenarioSet,
  buildSensitivity,
  exitComparison,
  lotQty,
  mvScan,
  niceTicks,
  soldByWeight,
  suggestTrim,
  toConfig,
} from '../src/domain/preEarnings'

const config = toConfig(DEFAULT_INPUTS)
const model = buildModel(config)

describe('pre-earnings model', () => {
  it('matches the default example from the original tool', () => {
    expect(model.sold).toBe(3_000)
    expect(model.remain).toBe(7_000)
    expect(model.buyQty).toBe(3_000)
    expect(model.finalQty).toBe(10_000)
    expect(model.post).toBe(16_500)
    expect(model.mEff).toBeCloseTo(0.1)
    expect(model.proceeds).toBe(44_887_500)
    expect(model.buyCost).toBe(49_574_250)
    expect(model.hold).toBe(165_000_000)
    expect(model.no).toBe(160_387_500)
    expect(model.cv).toBe(160_313_250)
    expect(model.dHold).toBe(15_000_000)
    expect(model.dNo).toBe(10_387_500)
    expect(model.dCov).toBe(10_313_250)
    expect(model.vsNo).toBe(-4_612_500)
    expect(model.vsCov).toBe(-4_686_750)
    expect(model.exitUnit).toBe(14_962.5)
    expect(model.cash).toBe(-4_686_750)
  })

  it('rounds lots down when selling and keeps the remainder', () => {
    expect(lotQty(3_099, true)).toBe(3_000)
    expect(lotQty(3_099, false)).toBe(3_099)
  })

  it('computes the sell quantity for a target weight', () => {
    const weighted = soldByWeight({ ...config, NAV: 200_000_000, targetW: 0.15 })
    expect(weighted).toBe(8_100)
  })

  it('falls back to the sell percentage when NAV is too small', () => {
    const fallback = buildModel({ ...config, mode: 'weight', NAV: 100_000_000 })
    expect(fallback.wMode).toBe(false)
    expect(fallback.wNote).toBe('weight-unavailable')
    expect(fallback.sold).toBe(3_000)
  })

  it('computes break-even prices', () => {
    const be = breakEven(config, model)
    expect(be.be1).toBe(14_962.5)
    expect(be.be2).toBeCloseTo(14_940.07, 1)
    expect(be.bePc).toBeCloseTo(14_940.09, 1)
  })

  it('suggests the minimum trim for a maximum loss', () => {
    const dropped = buildModel({ ...config, m: -0.1 })
    const suggestion = suggestTrim(config, dropped)
    expect(suggestion.kind).toBe('suggest')
    expect(suggestion.requiredShares).toBe(3_500)
    expect(suggestion.requiredPct).toBe(35)
  })

  it('reports when no trim is needed or the limit is disabled', () => {
    expect(suggestTrim(config, model).kind).toBe('no-drop')
    const smallDrop = buildModel({ ...config, m: -0.05 })
    expect(suggestTrim(config, smallDrop).kind).toBe('within-limit')
    expect(suggestTrim({ ...config, maxLoss: 0 }, model).kind).toBe('disabled')
  })

  it('compares exiting with holding the sold shares', () => {
    const exit = exitComparison(config, model)
    expect(exit.holdPL).toBe(4_500_000)
    expect(exit.exitPL).toBe(-112_500)
    expect(exit.holdPct).toBeCloseTo(10)
    expect(exit.exitPct).toBeCloseTo(-0.25)
  })
})

describe('scenarios and sensitivity', () => {
  const set = buildScenarioSet(config)

  it('normalises probabilities and prices', () => {
    expect(set.total).toBe(100)
    expect(set.rows.map((row) => row.weight)).toEqual([0.3, 0.4, 0.3])
    expect(set.rows[0].price).toBeCloseTo(16_050)
    expect(set.rows[1].price).toBeCloseTo(15_000)
    expect(set.rows[2].price).toBeCloseTo(13_950)
  })

  it('builds a sensitivity table with the selected move first', () => {
    const rows = buildSensitivity(config, model)
    expect(rows).toHaveLength(10)
    expect(rows[0].selected).toBe(true)
    expect(rows[0].movePct).toBeCloseTo(10)
    expect(rows[0].dNo).toBe(model.dNo)
  })

  it('suggests a mean-variance sell ratio inside 0-100%', () => {
    const mv = mvScan(config, set)
    expect(mv).not.toBeNull()
    expect(mv?.pct).toBeGreaterThanOrEqual(0)
    expect(mv?.pct).toBeLessThanOrEqual(100)
    expect(mv?.sold).toBeGreaterThanOrEqual(0)
  })

  it('builds the heatmap grid', () => {
    const heat = buildHeatmap(config, set, 'cover')
    expect(heat.cols).toHaveLength(9)
    expect(heat.rows).toHaveLength(11)
    expect(heat.rows[3].sellPct).toBe(30)
    expect(heat.rows[3].sold).toBe(3_000)
    expect(heat.maxAbs).toBeGreaterThan(0)
  })
})

describe('limit locks and chart ticks', () => {
  it('builds five down and five up sessions', () => {
    const locks = buildLockTables(config, model)
    expect(locks.down).toHaveLength(5)
    expect(locks.up).toHaveLength(5)
    expect(locks.down[0].price).toBeCloseTo(13_950)
    expect(locks.up[0].price).toBeCloseTo(16_050)
    expect(locks.lockLoss).toBeGreaterThan(0)
    expect(locks.lockPct).toBeGreaterThan(0)
  })

  it('generates nice ticks around zero', () => {
    const ticks = niceTicks(-1_000, 2_000)
    expect(ticks.lo).toBeLessThanOrEqual(-1_000)
    expect(ticks.hi).toBeGreaterThanOrEqual(2_000)
    expect(ticks.ticks).toContain(0)
  })
})
