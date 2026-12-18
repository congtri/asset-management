import { formatMoney, formatNumber, formatPercent } from '../domain/money'
import type { GroupComparison } from '../domain/netWorth'
import {
  gainLossOf,
  realisableValue,
  totalGainLoss,
  type GainLoss,
} from '../domain/performance'
import type {
  Asset,
  AssetGroup,
  Liability,
  LiabilityTerm,
  Locale,
} from '../domain/types'
import { GROUP_META } from '../domain/types'
import type { ReactNode } from 'react'
import { useI18n } from '../i18n'
import { Badge, Card } from './ui'
import { Icon } from './icons'
import { Money } from './Money'

const ASSET_SECTIONS: Array<{
  label: string
  groups: AssetGroup[]
  splitByGroup?: boolean
}> = [
  { label: 'Cash and savings', groups: ['cash', 'savings'] },
  { label: 'Investments', groups: ['stocks', 'gold', 'realEstate'], splitByGroup: true },
  { label: 'Other assets', groups: ['other'] },
]

const LIABILITY_TERMS: Array<{ term: LiabilityTerm; label: string }> = [
  { term: 'shortTerm', label: 'Short-term debt' },
  { term: 'longTerm', label: 'Long-term debt' },
]

function trendOf(delta: number): 'is-up' | 'is-down' | 'is-flat' {
  return delta > 0 ? 'is-up' : delta < 0 ? 'is-down' : 'is-flat'
}

function changeTone(value: number | null): 'pos' | 'neg' | '' {
  if (value === null || value === 0) return ''
  return value > 0 ? 'pos' : 'neg'
}

function changeText(value: number | null, locale: Locale): string {
  if (value === null || !Number.isFinite(value)) return '—'
  if (value === 0) return formatPercent(0, locale)
  return `${value > 0 ? '+' : '−'}${formatPercent(Math.abs(value), locale)}`
}

function GroupComparisonLine({ comparison }: { comparison: GroupComparison }) {
  const { t, locale } = useI18n()
  return (
    <div className="balance-comparison">
      <span className="balance-comparison-item">
        <span className="balance-comparison-label">{t('QoQ')}</span>
        <span className={`num balance-comparison-value ${changeTone(comparison.qoq)}`.trim()}>
          {changeText(comparison.qoq, locale)}
        </span>
      </span>
      <span className="balance-comparison-item">
        <span className="balance-comparison-label">{t('YoY')}</span>
        <span className={`num balance-comparison-value ${changeTone(comparison.yoy)}`.trim()}>
          {changeText(comparison.yoy, locale)}
        </span>
      </span>
    </div>
  )
}

/** A compact, colour-coded gain/loss badge with an arrow and percentage. */
function GainPill({ gain, summary = false }: { gain: GainLoss; summary?: boolean }) {
  const { t, locale } = useI18n()
  const trend = trendOf(gain.delta)
  const label = trend === 'is-up' ? t('Gain') : trend === 'is-down' ? t('Loss') : t('At cost')

  return (
    <span
      className={`balance-delta ${trend}${summary ? ' is-summary' : ''}`}
      title={t('Gain/loss versus cost')}
      aria-label={`${label} ${formatMoney(Math.abs(gain.delta), locale)} ${formatPercent(
        Math.abs(gain.percent),
        locale,
      )}`}
    >
      {trend !== 'is-flat' && (
        <Icon
          name={trend === 'is-up' ? 'arrowUpRight' : 'arrowDownRight'}
          size={summary ? 10 : 9}
        />
      )}
      <span className="balance-delta-amount">
        {formatMoney(Math.abs(gain.delta), locale)}
      </span>
      <span className="balance-delta-pct">
        {formatPercent(Math.abs(gain.percent), locale)}
      </span>
    </span>
  )
}

export function BalanceSheet({
  assets,
  liabilities,
  totalAssets,
  totalLiabilities,
  netWorth,
  subtitle,
  hideValues = false,
  comparisons,
  variant = 'holdings',
}: {
  assets: Asset[]
  liabilities: Liability[]
  totalAssets: number
  totalLiabilities: number
  netWorth: number
  subtitle?: string
  hideValues?: boolean
  comparisons?: Partial<Record<AssetGroup, GroupComparison>>
  variant?: 'holdings' | 'categories'
}) {
  const { t, locale } = useI18n()

  const gainOf = (asset: Asset) => gainLossOf(asset, realisableValue(asset))
  const assetGain = totalGainLoss(assets)
  const renderAsset = (asset: Asset, showGroup: boolean) => {
    const gain = gainOf(asset)
    const detailParts: ReactNode[] = []
    if (showGroup) detailParts.push(t(GROUP_META[asset.group].label))
    if (asset.quantity !== undefined) {
      detailParts.push(
        hideValues ? (
          <span key="quantity" aria-label={t('Count hidden')}>
            ***
          </span>
        ) : (
          `${formatNumber(asset.quantity, locale, 4)}${asset.unit ? ` ${asset.unit}` : ''}`
        ),
      )
    }
    if (asset.note) detailParts.push(asset.note)

    return (
      <li className="balance-item" key={asset.id}>
        <div className="balance-item-main">
          <strong>{asset.name}</strong>
          {detailParts.length > 0 && (
            <small>
              {detailParts.map((part, index) => (
                <span key={index}>
                  {index > 0 ? ' · ' : null}
                  {part}
                </span>
              ))}
            </small>
          )}
        </div>
        <div className="balance-item-value">
          <Money value={asset.value} masked={hideValues} />
          {gain && !hideValues && <GainPill gain={gain} />}
        </div>
      </li>
    )
  }

  const renderCategory = (asset: Asset, showDot: boolean) => {
    const comparison = comparisons?.[asset.group]
    const label = t(GROUP_META[asset.group].label)
    return (
      <li
        className={`balance-item balance-category-item${comparison ? ' has-comparison' : ''}`.trim()}
        key={asset.id}
      >
        <div className="balance-item-main">
          <strong>
            {showDot && (
              <span
                className="legend-dot"
                style={{ background: GROUP_META[asset.group].color }}
                aria-hidden="true"
              />
            )}
            {label}
          </strong>
        </div>
        <div className="balance-item-value">
          <Money value={asset.value} masked={hideValues} />
        </div>
        {comparison && <GroupComparisonLine comparison={comparison} />}
      </li>
    )
  }

  return (
    <Card
      className="balance-sheet"
      title={t('Balance sheet')}
      subtitle={subtitle}
      padded={false}
    >
        <div className="balance-columns">
          <section className="balance-column">
            <header className="balance-column-head">
              <h3>{t('Assets')}</h3>
              <div className="balance-column-total">
                <strong className="num"><Money value={totalAssets} masked={hideValues} /></strong>
                {assetGain && !hideValues && <GainPill gain={assetGain} summary />}
              </div>
            </header>
            {ASSET_SECTIONS.map((section) => {
              const sectionAssets = assets.filter((asset) =>
                section.groups.includes(asset.group),
              )
              if (sectionAssets.length === 0) return null
              const sectionTotal = sectionAssets.reduce(
                (sum, asset) => sum + Math.round(asset.value),
                0,
              )
              const sectionGain = totalGainLoss(sectionAssets)
              return (
                <div className="balance-group" key={section.label}>
                  <header className="balance-group-head">
                    <span>{t(section.label)}</span>
                    <span className="balance-group-values">
                      <strong className="num"><Money value={sectionTotal} masked={hideValues} /></strong>
                      {sectionGain && !hideValues && <GainPill gain={sectionGain} summary />}
                    </span>
                  </header>
                  {variant === 'categories' ? (
                    <ul className="balance-items">
                      {sectionAssets.map((asset) =>
                        renderCategory(asset, section.splitByGroup === true),
                      )}
                    </ul>
                  ) : section.splitByGroup ? (
                    <div className="balance-subgroups">
                      {section.groups.map((group) => {
                        const groupAssets = sectionAssets.filter((asset) => asset.group === group)
                        if (groupAssets.length === 0) return null
                        const groupTotal = groupAssets.reduce(
                          (sum, asset) => sum + Math.round(asset.value),
                          0,
                        )
                        const groupGain = totalGainLoss(groupAssets)
                        return (
                          <section className="balance-subgroup" key={group}>
                            <header className="balance-subgroup-head">
                              <span className="balance-subgroup-label">
                                <span
                                  className="legend-dot"
                                  style={{ background: GROUP_META[group].color }}
                                  aria-hidden="true"
                                />
                                {t(GROUP_META[group].label)}
                              </span>
                              <span className="balance-group-values">
                                <strong className="num"><Money value={groupTotal} masked={hideValues} /></strong>
                                {groupGain && !hideValues && <GainPill gain={groupGain} summary />}
                              </span>
                            </header>
                            <ul className="balance-items">
                              {groupAssets.map((asset) => renderAsset(asset, false))}
                            </ul>
                          </section>
                        )
                      })}
                    </div>
                  ) : (
                    <ul className="balance-items">
                      {sectionAssets.map((asset) => renderAsset(asset, true))}
                    </ul>
                  )}
                </div>
              )
            })}
            {assets.length === 0 && <p className="balance-empty">{t('No active assets')}</p>}
          </section>

          <section className="balance-column">
            <header className="balance-column-head">
              <h3>{t('Liabilities')}</h3>
              <strong className="num">
                <Money value={totalLiabilities} masked={hideValues} />
              </strong>
            </header>
            {LIABILITY_TERMS.map(({ term, label }) => {
              const termLiabilities = liabilities.filter((liability) => liability.term === term)
              if (termLiabilities.length === 0) return null
              const termTotal = termLiabilities.reduce(
                (sum, liability) => sum + Math.round(liability.amount),
                0,
              )
              return (
                <div className="balance-group" key={term}>
                  <header className="balance-group-head">
                    <span>{t(label)}</span>
                    <strong className="num"><Money value={termTotal} masked={hideValues} /></strong>
                  </header>
                  <ul className="balance-items">
                    {termLiabilities.map((liability) => (
                      <li className="balance-item" key={liability.id}>
                        <div className="balance-item-main">
                          <strong>{liability.name}</strong>
                          {liability.note && <small>{liability.note}</small>}
                        </div>
                        <div className="balance-item-value">
                          <Money value={liability.amount} masked={hideValues} />
                          <Badge tone="neutral">{t(label)}</Badge>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
            {liabilities.length === 0 && (
              <p className="balance-empty">{t('No liabilities recorded.')}</p>
            )}
          </section>
        </div>

        <footer className="balance-summary">
          <div>
            <span>{t('Total assets')}</span>
            <strong><Money value={totalAssets} masked={hideValues} /></strong>
          </div>
          <div>
            <span>{t('Total liabilities')}</span>
            <strong><Money value={totalLiabilities} masked={hideValues} /></strong>
          </div>
          <div className="balance-net-worth">
            <span>{t('Net worth')}</span>
            <strong>
              <Money
                value={netWorth}
                masked={hideValues}
                className={
                  variant === 'categories' ? changeTone(netWorth) : ''
                }
              />
            </strong>
          </div>
        </footer>
    </Card>
  )
}
