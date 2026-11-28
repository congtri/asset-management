export type TrimMode = 'pct' | 'weight'

export interface ScenarioInput {
  movePct: number
  probability: number
}

export interface PreEarningsInputs {
  shares: number
  cost: number
  price: number
  nav: number
  sellPct: number
  mode: TrimMode
  targetWeightPct: number
  lot: boolean
  coverPct: number
  maxLoss: number
  movePct: number
  postPrice: number
  afterPct: number
  sellPrice: number
  coverPrice: number
  feePct: number
  taxPct: number
  bandPct: number
  tPlus: number
  cashRatePct: number
  cashDays: number
  fillPct: number
  scenarios: ScenarioInput[]
  lambda: number
}

export const DEFAULT_INPUTS: PreEarningsInputs = {
  shares: 10_000,
  cost: 15_000,
  price: 15_000,
  nav: 0,
  sellPct: 30,
  mode: 'pct',
  targetWeightPct: 15,
  lot: true,
  coverPct: 100,
  maxLoss: 10_000_000,
  movePct: 10,
  postPrice: 0,
  afterPct: 0,
  sellPrice: 0,
  coverPrice: 0,
  feePct: 0.15,
  taxPct: 0.1,
  bandPct: 7,
  tPlus: 2,
  cashRatePct: 0,
  cashDays: 5,
  fillPct: 10,
  scenarios: [
    { movePct: 7, probability: 30 },
    { movePct: 0, probability: 40 },
    { movePct: -7, probability: 30 },
  ],
  lambda: 2,
}

export interface PreEarningsConfig {
  N: number
  C: number
  P: number
  NAV: number
  s: number
  mode: TrimMode
  targetW: number
  lot: boolean
  cov: number
  maxLoss: number
  m: number
  postIn: number
  aft: number
  sellPx: number
  coverPx: number
  fee: number
  tax: number
  band: number
  tPlus: number
  cashRate: number
  cashDays: number
  fill: number
  lambda: number
  scenarios: Array<{ move: number; probability: number }>
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

export function toConfig(input: PreEarningsInputs): PreEarningsConfig {
  return {
    N: Math.max(0, input.shares),
    C: Math.max(0, input.cost),
    P: Math.max(0, input.price),
    NAV: Math.max(0, input.nav),
    s: clamp(input.sellPct / 100, 0, 1),
    mode: input.mode,
    targetW: clamp(input.targetWeightPct / 100, 0, 1),
    lot: input.lot,
    cov: clamp(input.coverPct / 100, 0, 1),
    maxLoss: Math.max(0, input.maxLoss),
    m: clamp(input.movePct / 100, -0.99, 1),
    postIn: Math.max(0, input.postPrice),
    aft: clamp(input.afterPct / 100, -0.99, 1),
    sellPx: Math.max(0, input.sellPrice),
    coverPx: Math.max(0, input.coverPrice),
    fee: Math.max(0, input.feePct) / 100,
    tax: Math.max(0, input.taxPct) / 100,
    band: clamp((input.bandPct || 7) / 100, 0.001, 0.5),
    tPlus: Math.max(0, Math.round(input.tPlus)),
    cashRate: Math.max(0, input.cashRatePct) / 100,
    cashDays: Math.max(0, input.cashDays),
    fill: clamp(input.fillPct / 100, 0, 1),
    lambda: Math.max(0, input.lambda),
    scenarios: input.scenarios.map((scenario) => ({
      move: clamp(scenario.movePct / 100, -0.99, 1),
      probability: Math.max(0, scenario.probability),
    })),
  }
}

export function lotQty(value: number, lot: boolean): number {
  return lot ? Math.floor(value / 100 + 1e-9) * 100 : value
}

export function soldQty(config: PreEarningsConfig, ratio: number): number {
  return Math.min(config.N, lotQty(config.N * ratio, config.lot))
}

/**
 * Shares to sell so the stock weight after trimming does not exceed targetW.
 * Returns null when NAV is missing or smaller than the current stock value.
 */
export function soldByWeight(config: PreEarningsConfig): number | null {
  const { N, P, NAV, fee, tax, lot } = config
  if (!(NAV > 0) || NAV < N * P) return null
  const Ps = config.sellPx > 0 ? config.sellPx : P
  const d = P - Ps * (1 - fee - tax)
  const w = config.targetW
  const denominator = P - w * d
  if (denominator <= 0) return N
  let qty = (N * P - w * NAV) / denominator
  if (qty <= 0) return 0
  qty = Math.min(N, qty)
  if (lot) qty = Math.min(N, Math.ceil(qty / 100 - 1e-9) * 100)
  return qty
}

export interface EvalSold {
  price: number
  sold: number
  remain: number
  buyQty: number
  finalQty: number
  proceeds: number
  carry: number
  buyCost: number
  hold: number
  no: number
  cv: number
  dHold: number
  dNo: number
  dCov: number
  vsNo: number
  vsCov: number
  holdPL: number
}

/**
 * Outcome of selling `sold` shares and buying back `covRatio` of them when the
 * post-earnings price is `price`. `coverPrice` overrides the re-buy price.
 */
export function evalSold(
  config: PreEarningsConfig,
  sold: number,
  covRatio: number,
  price: number,
  coverPrice = 0,
): EvalSold {
  const { N, C, P, fee, tax } = config
  const Ps = config.sellPx > 0 ? config.sellPx : P
  const remain = N - sold
  const buyQty = lotQty(sold * covRatio, config.lot)
  const buyUnit = coverPrice > 0 ? coverPrice : price
  const proceeds = sold * Ps * (1 - fee - tax)
  const carry = (proceeds * config.cashRate * config.cashDays) / 365
  const buyCost = buyQty * buyUnit * (1 + fee)
  const finalQty = remain + buyQty
  const hold = N * price
  const no = remain * price + proceeds + carry
  const cv = finalQty * price + proceeds + carry - buyCost
  return {
    price,
    sold,
    remain,
    buyQty,
    finalQty,
    proceeds,
    carry,
    buyCost,
    hold,
    no,
    cv,
    dHold: hold - N * P,
    dNo: no - N * P,
    dCov: cv - N * P,
    vsNo: no - hold,
    vsCov: cv - hold,
    holdPL: hold - N * C,
  }
}

export type WeightNote = 'weight-unavailable' | null

export interface PreEarningsModel extends EvalSold {
  Ps: number
  post: number
  mEff: number
  wMode: boolean
  wNote: WeightNote
  exitUnit: number
  sEff: number
  Pc: number
  cash: number
}

export function buildModel(config: PreEarningsConfig): PreEarningsModel {
  const { N, P, fee, tax } = config
  const Ps = config.sellPx > 0 ? config.sellPx : P
  let sold: number
  let wMode = false
  let wNote: WeightNote = null

  if (config.mode === 'weight') {
    const weighted = soldByWeight(config)
    if (weighted == null) {
      sold = soldQty(config, config.s)
      wNote = 'weight-unavailable'
    } else {
      sold = weighted
      wMode = true
    }
  } else {
    sold = soldQty(config, config.s)
  }

  const post = config.postIn > 0 ? config.postIn : P * (1 + config.m)
  const mEff = P > 0 ? post / P - 1 : 0
  const outcome = evalSold(config, sold, config.cov, post, config.coverPx)
  const exitUnit = Ps * (1 - fee - tax)
  const buyUnit = config.coverPx > 0 ? config.coverPx : post

  return {
    ...outcome,
    Ps,
    post,
    mEff,
    wMode,
    wNote,
    exitUnit,
    sEff: N > 0 ? sold / N : 0,
    Pc: buyUnit,
    cash: outcome.proceeds + outcome.carry - outcome.buyCost,
  }
}

export interface ScenarioRow {
  move: number
  probability: number
  weight: number
  price: number
}

export interface ScenarioSet {
  rows: ScenarioRow[]
  total: number
}

export function buildScenarioSet(config: PreEarningsConfig): ScenarioSet {
  const total = config.scenarios.reduce((sum, scenario) => sum + scenario.probability, 0)
  return {
    total,
    rows: config.scenarios.map((scenario) => ({
      move: scenario.move,
      probability: scenario.probability,
      weight: total > 0 ? scenario.probability / total : 0,
      price: config.P * (1 + scenario.move),
    })),
  }
}

export interface MvResult {
  pct: number
  sold: number
  utility: number
}

/** Mean-variance scan over sell ratios, using the probability scenarios. */
export function mvScan(config: PreEarningsConfig, set: ScenarioSet): MvResult | null {
  const base = config.N * config.P
  if (!(base > 0) || !(set.total > 0)) return null

  let best: MvResult | null = null
  for (let pct = 0; pct <= 100; pct++) {
    const sold = soldQty(config, pct / 100)
    const outcomes = set.rows.map((row) => evalSold(config, sold, 0, row.price).dNo / base)
    const ev = set.rows.reduce((sum, row, index) => sum + row.weight * outcomes[index], 0)
    const variance = set.rows.reduce(
      (sum, row, index) => sum + row.weight * (outcomes[index] - ev) ** 2,
      0,
    )
    const utility = ev - (config.lambda / 2) * variance
    if (!best || utility > best.utility + 1e-12) {
      best = { pct, sold, utility }
    }
  }
  return best
}

export type PStarResult =
  | { type: 'zero' | 'always' | 'never' }
  | { type: 'above' | 'below'; threshold: number }

/** Probability of the bad scenario at which trimming starts beating holding. */
export function pStar(
  outcomes: EvalSold[],
  set: ScenarioSet,
  key: 'vsNo' | 'vsCov',
): PStarResult {
  if (outcomes.length < 3) return { type: 'zero' }
  const worst = outcomes[2][key]
  const p0 = set.rows[0]?.probability ?? 0
  const p1 = set.rows[1]?.probability ?? 0
  const base =
    p0 + p1 > 0
      ? (p0 * outcomes[0][key] + p1 * outcomes[1][key]) / (p0 + p1)
      : outcomes[1][key]

  if (Math.abs(worst) < 0.5 && Math.abs(base) < 0.5) return { type: 'zero' }
  if (worst >= 0 && base >= 0) return { type: 'always' }
  if (worst <= 0 && base <= 0) return { type: 'never' }
  return {
    type: worst > 0 ? 'above' : 'below',
    threshold: (base / (base - worst)) * 100,
  }
}

export interface Ticks {
  lo: number
  hi: number
  ticks: number[]
}

export function niceTicks(lo: number, hi: number): Ticks {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi - lo < 1e-9) {
    lo = Math.min(lo, 0) - 1
    hi = Math.max(hi, 0) + 1
  }
  const raw = (hi - lo) / 4
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const normalized = raw / magnitude
  const step =
    (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude
  const a = Math.floor(lo / step) * step
  const b = Math.ceil(hi / step) * step
  const ticks: number[] = []
  for (let value = a; value <= b + step / 2; value += step) ticks.push(value)
  return { lo: a, hi: b, ticks }
}

export interface SensitivityRow extends EvalSold {
  movePct: number
  selected: boolean
}

export function buildSensitivity(
  config: PreEarningsConfig,
  model: PreEarningsModel,
): SensitivityRow[] {
  const moves = [model.mEff * 100, -15, -10, -7, -5, 0, 5, 7, 10, 15]
  return moves.map((movePct, index) => ({
    movePct,
    selected: index === 0,
    ...evalSold(
      config,
      model.sold,
      config.cov,
      index === 0 ? model.post : config.P * (1 + movePct / 100),
    ),
  }))
}

export type HeatMetric = 'cover' | 'trim' | 'pct'

export interface HeatRow {
  sellPct: number
  sold: number
  values: number[]
  ev: number | null
}

export interface Heatmap {
  cols: number[]
  rows: HeatRow[]
  maxAbs: number
}

export function buildHeatmap(
  config: PreEarningsConfig,
  set: ScenarioSet,
  metric: HeatMetric,
): Heatmap {
  const cols = [-15, -10, -7, -5, 0, 5, 7, 10, 15]
  const sellPcts = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
  const pick = (outcome: EvalSold) =>
    metric === 'cover' ? outcome.vsCov : outcome.vsNo

  const rows = sellPcts.map((sellPct) => {
    const sold = soldQty(config, sellPct / 100)
    const values = cols.map((col) =>
      metric === 'pct'
        ? config.N * config.P > 0
          ? (evalSold(config, sold, config.cov, config.P * (1 + col / 100)).vsNo /
              (config.N * config.P)) *
            100
          : 0
        : pick(evalSold(config, sold, config.cov, config.P * (1 + col / 100))),
    )
    const ev =
      set.total > 0
        ? set.rows.reduce(
            (sum, row) =>
              sum + row.weight * pick(evalSold(config, sold, config.cov, row.price)),
            0,
          )
        : null
    return { sellPct, sold, values, ev }
  })

  let maxAbs = 0
  for (const row of rows) {
    for (const value of row.values) maxAbs = Math.max(maxAbs, Math.abs(value))
    if (row.ev != null) maxAbs = Math.max(maxAbs, Math.abs(row.ev))
  }

  return { cols, rows, maxAbs }
}

export interface LockDownRow {
  sessions: number
  price: number
  dHold: number
  dNo: number
  vs: number
  stuckHold: number
  stuckTrim: number
}

export interface LockUpRow {
  sessions: number
  price: number
  dHold: number
  dNo: number
  dCov: number
  vs: number
  unfilled: number
}

export interface LockTables {
  down: LockDownRow[]
  up: LockUpRow[]
  lockLoss: number
  lockPct: number
}

export function buildLockTables(
  config: PreEarningsConfig,
  model: PreEarningsModel,
): LockTables {
  const { N, P, band: b, fill: f, fee } = config
  const sessions = [1, 2, 3, 4, 5]
  const P1 = P * (1 + b)

  const down = sessions.map((count) => {
    const price = P * (1 - b) ** count
    const outcome = evalSold(config, model.sold, 0, price)
    return {
      sessions: count,
      price,
      dHold: outcome.dHold,
      dNo: outcome.dNo,
      vs: outcome.vsNo,
      stuckHold: N * price * (1 - f),
      stuckTrim: model.remain * price * (1 - f),
    }
  })

  const up = sessions.map((count) => {
    const price = P * (1 + b) ** count
    const cost = model.buyQty * (f * P1 + (1 - f) * price) * (1 + fee)
    const cv = model.finalQty * price + model.proceeds + model.carry - cost
    return {
      sessions: count,
      price,
      dHold: N * price - N * P,
      dNo: model.remain * price + model.proceeds + model.carry - N * P,
      dCov: cv - N * P,
      vs: cv - N * price,
      unfilled: model.buyQty * (1 - f),
    }
  })

  const lockSessions = config.tPlus
  const lockLoss =
    model.buyQty > 0 && lockSessions > 0
      ? model.buyQty * model.Pc * (1 - (1 - b) ** lockSessions)
      : 0

  return {
    down,
    up,
    lockLoss,
    lockPct:
      model.buyQty > 0 && lockSessions > 0
        ? (1 - (1 - b) ** lockSessions) * 100
        : 0,
  }
}

export type TrimSuggestionKind =
  | 'disabled'
  | 'no-drop'
  | 'within-limit'
  | 'cost-too-high'
  | 'unreachable'
  | 'suggest'

export interface TrimSuggestion {
  kind: TrimSuggestionKind
  lossAtPost: number
  maxLoss: number
  lossAtAll?: number
  requiredPct?: number
  requiredShares?: number
}

/** Minimum trim so the loss at the selected post-earnings price stays inside maxLoss. */
export function suggestTrim(
  config: PreEarningsConfig,
  model: PreEarningsModel,
): TrimSuggestion {
  const lossAtPost = Math.max(0, config.N * (config.P - model.post))
  if (config.maxLoss <= 0) {
    return { kind: 'disabled', lossAtPost, maxLoss: config.maxLoss }
  }
  if (model.post >= config.P) {
    return { kind: 'no-drop', lossAtPost, maxLoss: config.maxLoss }
  }
  if (lossAtPost <= config.maxLoss) {
    return { kind: 'within-limit', lossAtPost, maxLoss: config.maxLoss }
  }

  const carryFactor = (config.cashRate * config.cashDays) / 365
  const gainPerShare = model.exitUnit * (1 + carryFactor) - model.post
  if (gainPerShare <= 0) {
    return { kind: 'cost-too-high', lossAtPost, maxLoss: config.maxLoss }
  }

  const rawRatio = (lossAtPost - config.maxLoss) / (config.N * gainPerShare)
  if (rawRatio > 1 + 1e-9) {
    const lossAtAll = Math.max(
      0,
      config.N * config.P - config.N * model.exitUnit * (1 + carryFactor),
    )
    return {
      kind: 'unreachable',
      lossAtPost,
      maxLoss: config.maxLoss,
      lossAtAll,
    }
  }

  const ratio = Math.min(1, Math.max(0, rawRatio))
  let requiredShares = ratio * config.N
  if (config.lot) {
    requiredShares = Math.min(
      config.N,
      Math.ceil(requiredShares / 100 - 1e-9) * 100,
    )
  }
  return {
    kind: 'suggest',
    lossAtPost,
    maxLoss: config.maxLoss,
    requiredShares,
    requiredPct:
      config.N > 0
        ? Math.min(100, Math.ceil((requiredShares / config.N) * 100 - 1e-9))
        : 0,
  }
}

export interface BreakEven {
  be1: number | null
  be2: number | null
  bePc: number | null
}

export function breakEven(
  config: PreEarningsConfig,
  model: PreEarningsModel,
): BreakEven {
  if (model.sold <= 0) return { be1: null, be2: null, bePc: null }
  const be1 = model.exitUnit + model.carry / model.sold
  let be2: number | null = null
  if (config.coverPx > 0) {
    const dq = model.sold - model.buyQty
    be2 = dq > 0 ? (model.proceeds + model.carry - model.buyCost) / dq : null
  } else {
    be2 = (model.proceeds + model.carry) / (model.sold + model.buyQty * config.fee)
  }
  return { be1, be2, bePc: be1 / (1 + config.fee) }
}

export interface ExitComparison {
  holdUnit: number
  exitUnit: number
  holdValue: number
  exitValue: number
  holdPL: number
  exitPL: number
  holdPct: number
  exitPct: number
}

export function exitComparison(
  config: PreEarningsConfig,
  model: PreEarningsModel,
): ExitComparison {
  const holdUnit = model.post
  const holdValue = model.sold * holdUnit
  const holdPL = model.sold * (holdUnit - config.C)
  return {
    holdUnit,
    exitUnit: model.exitUnit,
    holdValue,
    exitValue: model.proceeds,
    holdPL,
    exitPL: model.sold * (model.exitUnit - config.C),
    holdPct: config.C > 0 ? (holdUnit / config.C - 1) * 100 : 0,
    exitPct: config.C > 0 ? (model.exitUnit / config.C - 1) * 100 : 0,
  }
}
