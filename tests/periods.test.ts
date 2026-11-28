import { describe, expect, it } from 'vitest'
import {
  comparePeriods,
  currentPeriod,
  formatDate,
  formatDateTime,
  isValidPeriod,
  nextPeriod,
  parseIsoDate,
  periodEnd,
  periodFromParts,
  periodLabel,
  periodOfDate,
  periodStart,
  previousPeriod,
  recentPeriods,
  todayIso,
} from '../src/domain/periods'

describe('periodOfDate', () => {
  it('maps January to Q1', () => {
    expect(periodOfDate('2026-01-15')).toBe('2026-Q1')
  })

  it('maps March to Q1', () => {
    expect(periodOfDate('2026-03-31')).toBe('2026-Q1')
  })

  it('maps April to Q2', () => {
    expect(periodOfDate('2026-04-01')).toBe('2026-Q2')
  })

  it('maps July to Q3', () => {
    expect(periodOfDate('2026-07-01')).toBe('2026-Q3')
  })

  it('maps December to Q4', () => {
    expect(periodOfDate('2026-12-31')).toBe('2026-Q4')
  })

  it('rejects invalid dates', () => {
    expect(() => periodOfDate('2026-13-01')).toThrow()
  })
})

describe('period construction', () => {
  it('builds a period from parts', () => {
    expect(periodFromParts(2026, 4)).toBe('2026-Q4')
  })

  it('rejects an invalid quarter', () => {
    expect(() => periodFromParts(2026, 5)).toThrow()
  })

  it('validates period strings', () => {
    expect(isValidPeriod('2026-Q2')).toBe(true)
    expect(isValidPeriod('2026-Q5')).toBe(false)
    expect(isValidPeriod('2026-02')).toBe(false)
  })
})

describe('period ranges', () => {
  it('starts Q2 in April', () => {
    expect(periodStart('2026-Q2')).toBe('2026-04-01')
  })

  it('ends Q1 on March 31', () => {
    expect(periodEnd('2026-Q1')).toBe('2026-03-31')
  })

  it('ends Q1 on March 31 in a leap year', () => {
    expect(periodEnd('2024-Q1')).toBe('2024-03-31')
  })

  it('ends Q4 on December 31', () => {
    expect(periodEnd('2026-Q4')).toBe('2026-12-31')
  })
})

describe('period navigation', () => {
  it('moves from Q1 to the previous Q4', () => {
    expect(previousPeriod('2026-Q1')).toBe('2025-Q4')
  })

  it('moves back one quarter', () => {
    expect(previousPeriod('2026-Q3')).toBe('2026-Q2')
  })

  it('moves from Q4 to the next Q1', () => {
    expect(nextPeriod('2026-Q4')).toBe('2027-Q1')
  })

  it('compares periods', () => {
    expect(comparePeriods('2026-Q1', '2026-Q2')).toBeLessThan(0)
  })

  it('lists recent periods newest first', () => {
    expect(recentPeriods('2026-Q2', 3)).toEqual(['2026-Q2', '2026-Q1', '2025-Q4'])
  })
})

describe('labels and dates', () => {
  it('labels quarters in English', () => {
    expect(periodLabel('2026-Q3', 'en')).toBe('Q3 2026')
  })

  it('labels quarters in Vietnamese', () => {
    expect(periodLabel('2026-Q3', 'vi')).toBe('Quý 3/2026')
  })

  it('computes the current quarter', () => {
    expect(currentPeriod(new Date(2026, 10, 27))).toBe('2026-Q4')
  })

  it('formats today as an ISO date', () => {
    expect(todayIso(new Date(2026, 0, 5))).toBe('2026-01-05')
  })

  it('parses dates without timezone drift', () => {
    const date = parseIsoDate('2026-03-01')
    expect(date.getFullYear()).toBe(2026)
    expect(date.getMonth()).toBe(2)
    expect(date.getDate()).toBe(1)
  })

  it('formats a readable date', () => {
    expect(formatDate('2026-03-01', 'en')).toContain('2026')
  })

  it('formats a readable date and time', () => {
    expect(formatDateTime('2026-03-01T10:30:00.000Z', 'en')).toContain('2026')
  })
})
