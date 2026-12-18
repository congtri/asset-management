import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_SELL_TAX_PERCENT,
  DEFAULT_TRADE_FEE_PERCENT,
  TRADE_JOURNAL_PREFERENCES_KEY,
  loadTradeJournalPreferences,
  saveTradeJournalFeePercent,
  saveTradeJournalTaxPercent,
} from '../src/lib/tradeJournalPreferences'

function stubLocalStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  const localStorage = {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value)
    }),
  }
  vi.stubGlobal('window', { localStorage })
  return { values, localStorage }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('trade journal preferences', () => {
  it('falls back to the original defaults when nothing is stored', () => {
    stubLocalStorage()
    expect(loadTradeJournalPreferences()).toEqual({
      feePercent: DEFAULT_TRADE_FEE_PERCENT,
      taxPercent: DEFAULT_SELL_TAX_PERCENT,
    })
  })

  it('saves fee and tax percentages independently', () => {
    const { values } = stubLocalStorage()

    saveTradeJournalFeePercent('0.03')
    expect(loadTradeJournalPreferences()).toEqual({
      feePercent: '0.03',
      taxPercent: '0.1',
    })

    saveTradeJournalTaxPercent('0,05%')
    expect(loadTradeJournalPreferences()).toEqual({
      feePercent: '0.03',
      taxPercent: '0,05%',
    })
    expect(JSON.parse(values.get(TRADE_JOURNAL_PREFERENCES_KEY)!)).toEqual({
      feePercent: '0.03',
      taxPercent: '0,05%',
    })
  })

  it('ignores invalid or empty values and keeps the saved value', () => {
    stubLocalStorage()
    saveTradeJournalFeePercent('0.03')

    saveTradeJournalFeePercent('')
    saveTradeJournalFeePercent('-1')
    saveTradeJournalFeePercent('abc')
    saveTradeJournalFeePercent('150')

    expect(loadTradeJournalPreferences().feePercent).toBe('0.03')
  })

  it('handles malformed or partially invalid stored data', () => {
    stubLocalStorage({ [TRADE_JOURNAL_PREFERENCES_KEY]: '{not json' })
    expect(loadTradeJournalPreferences().feePercent).toBe(DEFAULT_TRADE_FEE_PERCENT)

    stubLocalStorage({
      [TRADE_JOURNAL_PREFERENCES_KEY]: JSON.stringify({
        feePercent: '0.03',
        taxPercent: 'not-a-number',
      }),
    })
    expect(loadTradeJournalPreferences()).toEqual({
      feePercent: '0.03',
      taxPercent: DEFAULT_SELL_TAX_PERCENT,
    })
  })
})
