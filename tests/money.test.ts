import { describe, expect, it } from 'vitest'
import {
  formatMoney,
  formatNumber,
  formatPercent,
  parseMoneyInput,
  parseNumberInput,
  parseQuantityInput,
  parseSignedNumberInput,
  roundVnd,
  shareOf,
} from '../src/domain/money'

const clean = (value: string) => value.replace(/\u00a0/g, ' ')

describe('formatMoney', () => {
  it('groups English amounts with dots', () => {
    expect(clean(formatMoney(1_234_567, 'en'))).toContain('1.234.567')
  })

  it('groups Vietnamese amounts with dots', () => {
    expect(clean(formatMoney(1_234_567, 'vi'))).toContain('1.234.567')
  })

  it('renders compact notation', () => {
    expect(clean(formatMoney(1_500_000, 'en', { compact: true }))).toMatch(/1[.,]5M/)
  })

  it('adds a plus sign for positive signed amounts', () => {
    expect(clean(formatMoney(1_000, 'en', { signed: true }))).toContain('+')
  })

  it('does not sign zero', () => {
    const formatted = clean(formatMoney(-0, 'en', { signed: true }))
    expect(formatted.startsWith('+')).toBe(false)
    expect(formatted.startsWith('-')).toBe(false)
  })

  it('rounds fractional VND', () => {
    expect(clean(formatMoney(1_234.6, 'en'))).toContain('1.235')
  })
})

describe('formatNumber and formatPercent', () => {
  it('keeps fractional digits for quantities with dots and comma decimals', () => {
    expect(formatNumber(1.5, 'en', 2)).toBe('1,5')
    expect(formatNumber(12_345.5, 'en', 2)).toBe('12.345,5')
  })

  it('formats percentages', () => {
    expect(formatPercent(0.1234, 'en')).toBe('12.3%')
  })

  it('returns zero percent for invalid shares', () => {
    expect(formatPercent(Number.NaN, 'en')).toBe('0%')
  })
})

describe('shareOf', () => {
  it('computes a share', () => {
    expect(shareOf(25, 100)).toBe(0.25)
  })

  it('returns zero when the total is zero', () => {
    expect(shareOf(25, 0)).toBe(0)
  })

  it('clamps negative parts', () => {
    expect(shareOf(-25, 100)).toBe(0)
  })
})

describe('parseNumberInput', () => {
  it('parses plain digits', () => {
    expect(parseNumberInput('1234567')).toBe(1_234_567)
  })

  it('parses dot thousands separators', () => {
    expect(parseNumberInput('1.234.567')).toBe(1_234_567)
  })

  it('parses comma thousands separators', () => {
    expect(parseNumberInput('1,234,567')).toBe(1_234_567)
  })

  it('parses English decimals', () => {
    expect(parseNumberInput('1,234,567.89')).toBeCloseTo(1_234_567.89, 2)
  })

  it('parses Vietnamese decimals', () => {
    expect(parseNumberInput('1.234.567,89')).toBeCloseTo(1_234_567.89, 2)
  })

  it('treats a short single separator as a decimal', () => {
    expect(parseNumberInput('12,5')).toBe(12.5)
  })

  it('parses a k suffix', () => {
    expect(parseNumberInput('250k')).toBe(250_000)
  })

  it('parses a tr suffix', () => {
    expect(parseNumberInput('1.5tr')).toBe(1_500_000)
  })

  it('parses a Vietnamese ty suffix', () => {
    expect(parseNumberInput('2,5 tỷ')).toBe(2_500_000_000)
  })

  it('ignores spaces and currency symbols', () => {
    expect(parseNumberInput(' 1 000 000 ₫ ')).toBe(1_000_000)
  })

  it('rejects empty input', () => {
    expect(parseNumberInput('   ')).toBeNull()
  })

  it('rejects letters', () => {
    expect(parseNumberInput('abc')).toBeNull()
  })

  it('rejects negative input', () => {
    expect(parseNumberInput('-100')).toBeNull()
  })

  it('rejects malformed separators', () => {
    expect(parseNumberInput('1,2,3,4')).toBeNull()
  })
})

describe('parseSignedNumberInput', () => {
  it('parses dot-separated thousands', () => {
    expect(parseSignedNumberInput('1.000.000')).toBe(1_000_000)
  })

  it('parses negative values with grouping separators', () => {
    expect(parseSignedNumberInput('-1.234.567')).toBe(-1_234_567)
  })

  it('parses positive decimal values', () => {
    expect(parseSignedNumberInput('1.234,5')).toBe(1_234.5)
  })

  it('rejects an unfinished negative sign', () => {
    expect(parseSignedNumberInput('-')).toBeNull()
  })
})

describe('parseMoneyInput and parseQuantityInput', () => {
  it('rounds money to whole dong', () => {
    expect(parseMoneyInput('1.234,6')).toBe(1_235)
  })

  it('keeps quantity fractions', () => {
    expect(parseQuantityInput('1,5')).toBe(1.5)
  })

  it('treats three trailing digits as thousands for quantities', () => {
    expect(parseQuantityInput('1.500')).toBe(1500)
  })

  it('rounds quantities to four decimals', () => {
    expect(parseQuantityInput('0,123456')).toBe(0.1235)
  })
})

describe('roundVnd', () => {
  it('rounds halves up', () => {
    expect(roundVnd(10.5)).toBe(11)
  })

  it('returns zero for non-finite values', () => {
    expect(roundVnd(Number.POSITIVE_INFINITY)).toBe(0)
  })
})
