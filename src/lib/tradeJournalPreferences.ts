export const TRADE_JOURNAL_PREFERENCES_KEY = 'asset-ledger.tradeJournal.v1'
export const DEFAULT_TRADE_FEE_PERCENT = '0.15'
export const DEFAULT_SELL_TAX_PERCENT = '0.1'

export interface TradeJournalPreferences {
  feePercent: string
  taxPercent: string
}

function isPercentInput(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const normalized = value.trim().replace(/%/g, '').replace(',', '.')
  if (!normalized) return false
  const percent = Number(normalized)
  return Number.isFinite(percent) && percent >= 0 && percent <= 100
}

function storage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null
    return window.localStorage
  } catch {
    return null
  }
}

export function loadTradeJournalPreferences(): TradeJournalPreferences {
  const fallback: TradeJournalPreferences = {
    feePercent: DEFAULT_TRADE_FEE_PERCENT,
    taxPercent: DEFAULT_SELL_TAX_PERCENT,
  }
  try {
    const raw = storage()?.getItem(TRADE_JOURNAL_PREFERENCES_KEY)
    if (!raw) return fallback
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return fallback
    const record = parsed as Partial<Record<keyof TradeJournalPreferences, unknown>>
    return {
      feePercent: isPercentInput(record.feePercent)
        ? record.feePercent.trim()
        : fallback.feePercent,
      taxPercent: isPercentInput(record.taxPercent)
        ? record.taxPercent.trim()
        : fallback.taxPercent,
    }
  } catch {
    return fallback
  }
}

function savePreference(
  field: keyof TradeJournalPreferences,
  value: string,
): void {
  if (!isPercentInput(value)) return
  const target = storage()
  if (!target) return
  try {
    const current = loadTradeJournalPreferences()
    target.setItem(
      TRADE_JOURNAL_PREFERENCES_KEY,
      JSON.stringify({ ...current, [field]: value.trim() }),
    )
  } catch {
    // Storage can be unavailable in private mode; keep defaults for this session.
  }
}

export function saveTradeJournalFeePercent(value: string): void {
  savePreference('feePercent', value)
}

export function saveTradeJournalTaxPercent(value: string): void {
  savePreference('taxPercent', value)
}
