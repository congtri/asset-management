import {
  ASSET_GROUPS,
  type AssetGroup,
  type AssetGroupAssumption,
  type CorrelationAssumption,
  type MarketReturns,
  type PlanningRiskProfile,
  type PlanningRiskProfileName,
  type PortfolioScenarioAssumptions,
} from './types'

export interface PortfolioTemplate {
  id: PlanningRiskProfileName
  nameKey: string
  summaryKey: string
  riskKeys: string[]
  allocation: Partial<Record<AssetGroup, number>>
  riskProfile: PlanningRiskProfile
  assetGroups: AssetGroupAssumption[]
  correlations: CorrelationAssumption[]
  marketReturns: MarketReturns
}

/**
 * Illustrative Vietnam-market starting points. Every value is editable and the
 * weights apply to investable assets only. They are not investment advice.
 */
const VIETNAM_CORRELATIONS: CorrelationAssumption[] = [
  { groupA: 'cash', groupB: 'savings', correlation: 0.7 },
  { groupA: 'cash', groupB: 'stocks', correlation: 0.05 },
  { groupA: 'cash', groupB: 'gold', correlation: 0.1 },
  { groupA: 'cash', groupB: 'realEstate', correlation: 0.05 },
  { groupA: 'cash', groupB: 'other', correlation: 0.1 },
  { groupA: 'savings', groupB: 'stocks', correlation: 0.05 },
  { groupA: 'savings', groupB: 'gold', correlation: 0.1 },
  { groupA: 'savings', groupB: 'realEstate', correlation: 0.05 },
  { groupA: 'savings', groupB: 'other', correlation: 0.2 },
  { groupA: 'stocks', groupB: 'gold', correlation: 0.2 },
  { groupA: 'stocks', groupB: 'realEstate', correlation: 0.25 },
  { groupA: 'stocks', groupB: 'other', correlation: 0.5 },
  { groupA: 'gold', groupB: 'realEstate', correlation: 0.15 },
  { groupA: 'gold', groupB: 'other', correlation: 0.2 },
  { groupA: 'realEstate', groupB: 'other', correlation: 0.2 },
]

const VIETNAM_MARKET_RETURNS: MarketReturns = {
  bull: {
    cash: 0.01,
    savings: 0.07,
    stocks: 0.28,
    gold: 0.2,
    realEstate: 0.12,
    other: 0.12,
  },
  base: {
    cash: 0.01,
    savings: 0.055,
    stocks: 0.11,
    gold: 0.08,
    realEstate: 0.06,
    other: 0.08,
  },
  bear: {
    cash: 0.01,
    savings: 0.04,
    stocks: -0.22,
    gold: -0.12,
    realEstate: -0.05,
    other: -0.06,
  },
}

function groups(input: {
  cash: [number, number, number]
  savings: [number, number, number]
  stocks: [number, number, number]
  gold: [number, number, number]
  other: [number, number, number]
}): AssetGroupAssumption[] {
  const make = (
    group: AssetGroup,
    [minimumWeight, maximumWeight, liquidityIndex]: [number, number, number],
    expectedAnnualReturn: number,
    annualVolatility: number,
  ): AssetGroupAssumption => ({
    group,
    enabled: true,
    expectedAnnualReturn,
    annualVolatility,
    minimumWeight,
    maximumWeight,
    liquidity: liquidityIndex === 0 ? 'high' : liquidityIndex === 1 ? 'medium' : 'low',
  })
  return [
    make('cash', input.cash, 0.01, 0.005),
    make('savings', input.savings, 0.055, 0.015),
    make('stocks', input.stocks, 0.11, 0.22),
    make('gold', input.gold, 0.08, 0.18),
    {
      group: 'realEstate',
      enabled: false,
      expectedAnnualReturn: 0.07,
      annualVolatility: 0.12,
      minimumWeight: 0,
      maximumWeight: 0,
      liquidity: 'low',
    },
    make('other', input.other, 0.08, 0.1),
  ]
}

export const PORTFOLIO_TEMPLATES: PortfolioTemplate[] = [
  {
    id: 'conservative',
    nameKey: 'Conservative',
    summaryKey: 'Capital preservation: savings and gold anchor the portfolio.',
    riskKeys: [
      'Real returns may lag inflation if deposit rates fall.',
      'Low stock weight limits long-term growth.',
      'Savings and gold still carry interest-rate and USD/VND risk.',
    ],
    allocation: { cash: 0.15, savings: 0.5, stocks: 0.1, gold: 0.15, other: 0.1 },
    riskProfile: {
      profile: 'conservative',
      targetAnnualVolatility: 0.08,
      maximumDrawdownTolerance: 0.1,
      minimumLiquidAllocation: 0.6,
      maximumIlliquidAllocation: 0.1,
      capitalPreservation: 'high',
    },
    assetGroups: groups({
      cash: [0.1, 0.25, 0],
      savings: [0.4, 0.6, 0],
      stocks: [0, 0.15, 0],
      gold: [0.1, 0.2, 1],
      other: [0, 0.15, 1],
    }),
    correlations: VIETNAM_CORRELATIONS,
    marketReturns: VIETNAM_MARKET_RETURNS,
  },
  {
    id: 'moderate',
    nameKey: 'Moderate',
    summaryKey: 'Balanced growth with Vietnamese equities, gold and deposits.',
    riskKeys: [
      'Vietnamese equities can swing 20–30% within a year.',
      'Gold moves with world prices and the USD/VND rate.',
      'Property stays outside the investable weights and remains illiquid.',
    ],
    allocation: { cash: 0.1, savings: 0.35, stocks: 0.25, gold: 0.15, other: 0.15 },
    riskProfile: {
      profile: 'moderate',
      targetAnnualVolatility: 0.15,
      maximumDrawdownTolerance: 0.2,
      minimumLiquidAllocation: 0.45,
      maximumIlliquidAllocation: 0.15,
      capitalPreservation: 'medium',
    },
    assetGroups: groups({
      cash: [0, 0.15, 0],
      savings: [0.25, 0.45, 0],
      stocks: [0.15, 0.4, 0],
      gold: [0.1, 0.2, 1],
      other: [0.05, 0.2, 1],
    }),
    correlations: VIETNAM_CORRELATIONS,
    marketReturns: VIETNAM_MARKET_RETURNS,
  },
  {
    id: 'aggressive',
    nameKey: 'Aggressive',
    summaryKey: 'Long-term growth with a large Vietnamese equity allocation.',
    riskKeys: [
      'The portfolio can fall 30–50% in a deep market drawdown.',
      'Equity concentration raises sector and single-name risk.',
      'A long holding period and high drawdown tolerance are required.',
    ],
    allocation: { cash: 0.05, savings: 0.1, stocks: 0.5, gold: 0.2, other: 0.15 },
    riskProfile: {
      profile: 'aggressive',
      targetAnnualVolatility: 0.24,
      maximumDrawdownTolerance: 0.35,
      minimumLiquidAllocation: 0.25,
      maximumIlliquidAllocation: 0.2,
      capitalPreservation: 'low',
    },
    assetGroups: groups({
      cash: [0, 0.1, 0],
      savings: [0.05, 0.2, 0],
      stocks: [0.4, 0.6, 0],
      gold: [0.15, 0.25, 1],
      other: [0.05, 0.2, 1],
    }),
    correlations: VIETNAM_CORRELATIONS,
    marketReturns: VIETNAM_MARKET_RETURNS,
  },
]

export function portfolioTemplate(id: PlanningRiskProfileName): PortfolioTemplate {
  return PORTFOLIO_TEMPLATES.find((entry) => entry.id === id) ?? PORTFOLIO_TEMPLATES[1]
}

export interface TemplateInputs {
  allocation: Partial<Record<AssetGroup, number>>
  riskProfile: PlanningRiskProfile
  assumptions: PortfolioScenarioAssumptions
}

export function templateInputs(template: PortfolioTemplate): TemplateInputs {
  return {
    allocation: { ...template.allocation },
    riskProfile: { ...template.riskProfile },
    assumptions: {
      assetGroups: template.assetGroups.map((entry) => ({ ...entry })),
      correlations: template.correlations.map((entry) => ({ ...entry })),
      marketReturns: {
        bull: { ...template.marketReturns.bull },
        base: { ...template.marketReturns.base },
        bear: { ...template.marketReturns.bear },
      },
    },
  }
}

export function templateGroups(): AssetGroup[] {
  return ASSET_GROUPS.filter((group) => group !== 'realEstate')
}
