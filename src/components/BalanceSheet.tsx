import { formatMoney, formatNumber, formatPercent } from '../domain/money'
import {
  gainLossOf,
  realisableValue,
  totalGainLoss,
  type GainLoss,
} from '../domain/performance'
import type { Asset, AssetGroup, Liability, LiabilityTerm } from '../domain/types'
import { GROUP_META } from '../domain/types'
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
          size={summary ? 12 : 11}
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
}: {
  assets: Asset[]
  liabilities: Liability[]
  totalAssets: number
  totalLiabilities: number
  netWorth: number
}) {
  const { t, locale } = useI18n()

  const gainOf = (asset: Asset) => gainLossOf(asset, realisableValue(asset))
  const assetGain = totalGainLoss(assets)
  const renderAsset = (asset: Asset, showGroup: boolean) => {
    const gain = gainOf(asset)
    const detail = [
      showGroup ? t(GROUP_META[asset.group].label) : null,
      asset.quantity !== undefined
        ? `${formatNumber(asset.quantity, locale, 4)}${asset.unit ? ` ${asset.unit}` : ''}`
        : null,
      asset.note,
    ].filter(Boolean).join(' · ')

    return (
      <li className="balance-item" key={asset.id}>
        <div className="balance-item-main">
          <strong>{asset.name}</strong>
          {detail && <small>{detail}</small>}
        </div>
        <div className="balance-item-value">
          <Money value={asset.value} />
          {gain && <GainPill gain={gain} />}
        </div>
      </li>
    )
  }

  return (
    <Card
      className="balance-sheet"
      title={t('Balance sheet')}
      padded={false}
    >
        <div className="balance-columns">
          <section className="balance-column">
            <header className="balance-column-head">
              <h3>{t('Assets')}</h3>
              <div className="balance-column-total">
                <strong className="num"><Money value={totalAssets} /></strong>
                {assetGain && <GainPill gain={assetGain} summary />}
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
                      {sectionGain && <GainPill gain={sectionGain} summary />}
                      <strong className="num"><Money value={sectionTotal} /></strong>
                    </span>
                  </header>
                  {section.splitByGroup ? (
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
                              <span>{t(GROUP_META[group].label)}</span>
                              <span className="balance-group-values">
                                {groupGain && <GainPill gain={groupGain} summary />}
                                <strong className="num"><Money value={groupTotal} /></strong>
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
              <strong className="num"><Money value={totalLiabilities} /></strong>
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
                    <strong className="num"><Money value={termTotal} /></strong>
                  </header>
                  <ul className="balance-items">
                    {termLiabilities.map((liability) => (
                      <li className="balance-item" key={liability.id}>
                        <div className="balance-item-main">
                          <strong>{liability.name}</strong>
                          {liability.note && <small>{liability.note}</small>}
                        </div>
                        <div className="balance-item-value">
                          <Money value={liability.amount} />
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
            <strong><Money value={totalAssets} /></strong>
          </div>
          <div>
            <span>{t('Total liabilities')}</span>
            <strong><Money value={totalLiabilities} /></strong>
          </div>
          <div className="balance-net-worth">
            <span>{t('Net worth')}</span>
            <strong><Money value={netWorth} /></strong>
          </div>
        </footer>
    </Card>
  )
}
