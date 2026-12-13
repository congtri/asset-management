import { describe, expect, it } from 'vitest'
import {
  expectedAnnualReturn,
  isPositiveSemiDefinite,
  portfolioVolatility,
  totalWeight,
  validateAllocation,
  buildCovariance,
} from '../src/domain/portfolioAllocation'
import {
  PORTFOLIO_TEMPLATES,
  portfolioTemplate,
  templateInputs,
} from '../src/domain/portfolioTemplates'
import { ASSET_GROUPS } from '../src/domain/types'

const investable = ['cash', 'savings', 'stocks', 'gold', 'other'] as const

describe('Vietnam market templates', () => {
  it('provides three risk appetites', () => {
    expect(PORTFOLIO_TEMPLATES.map((template) => template.id)).toEqual([
      'conservative',
      'moderate',
      'aggressive',
    ])
  })

  it('weights add up to 100% and pass allocation constraints', () => {
    for (const template of PORTFOLIO_TEMPLATES) {
      expect(totalWeight(template.allocation)).toBeCloseTo(1, 10)
      const validation = validateAllocation(
        template.allocation,
        template.assetGroups,
        template.riskProfile,
        { investableGroups: investable },
      )
      expect(validation.issues).toEqual([])
    }
  })

  it('keeps real estate outside the investable weights', () => {
    for (const template of PORTFOLIO_TEMPLATES) {
      expect(template.allocation.realEstate ?? 0).toBe(0)
      const property = template.assetGroups.find((entry) => entry.group === 'realEstate')
      expect(property?.enabled).toBe(false)
    }
  })

  it('increases expected return and volatility with risk appetite', () => {
    const expected = PORTFOLIO_TEMPLATES.map((template) =>
      expectedAnnualReturn(template.allocation, template.assetGroups),
    )
    expect(expected[0]).toBeLessThan(expected[1] ?? 0)
    expect(expected[1]).toBeLessThan(expected[2] ?? 0)

    const volatility = PORTFOLIO_TEMPLATES.map((template) =>
      portfolioVolatility(
        template.allocation,
        template.assetGroups,
        template.correlations,
      ),
    )
    expect(volatility[0]).toBeLessThan(volatility[1] ?? 0)
    expect(volatility[1]).toBeLessThan(volatility[2] ?? 0)
  })

  it('ships a complete and valid correlation matrix', () => {
    for (const template of PORTFOLIO_TEMPLATES) {
      expect(template.correlations).toHaveLength(15)
      const covariance = buildCovariance(
        ASSET_GROUPS,
        template.assetGroups,
        template.correlations,
      )
      expect(covariance.matrix).not.toBeNull()
      expect(isPositiveSemiDefinite(covariance.matrix ?? [])).toBe(true)
    }
  })

  it('returns independent copies so edits do not mutate the template', () => {
    const template = portfolioTemplate('moderate')
    const inputs = templateInputs(template)
    inputs.allocation.cash = 0.99
    inputs.assumptions.assetGroups[0].expectedAnnualReturn = 99
    expect(template.allocation.cash).toBe(0.1)
    expect(template.assetGroups[0].expectedAnnualReturn).toBe(0.01)
  })
})
