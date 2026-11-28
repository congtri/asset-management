import { useState } from 'react'
import { db } from '../db/db'
import { formatMoney, formatNumber, formatPercent } from '../domain/money'
import { gainLossOf } from '../domain/performance'
import type { Asset, AssetGroup, Liability, LiabilityTerm } from '../domain/types'
import { GROUP_META } from '../domain/types'
import { useI18n } from '../i18n'
import { useToast } from './toast'
import { Icon } from './icons'
import { LiabilityForm } from './LiabilityForm'
import { Badge, Button, Card, ConfirmDialog } from './ui'
import { Money } from './Money'

const ASSET_SECTIONS: Array<{ label: string; groups: AssetGroup[] }> = [
  { label: 'Cash and savings', groups: ['cash', 'savings'] },
  { label: 'Investments', groups: ['stocks', 'gold'] },
  { label: 'Property and other', groups: ['realEstate', 'other'] },
]

const LIABILITY_TERMS: Array<{ term: LiabilityTerm; label: string }> = [
  { term: 'shortTerm', label: 'Short-term debt' },
  { term: 'longTerm', label: 'Long-term debt' },
]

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
  const { showToast } = useToast()
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Liability | null>(null)
  const [deleting, setDeleting] = useState<Liability | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const openAdd = () => {
    setEditing(null)
    setFormOpen(true)
  }

  const openEdit = (liability: Liability) => {
    setEditing(liability)
    setFormOpen(true)
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      await db.liabilities.delete(deleting.id)
      setDeleting(null)
      showToast(t('Liability deleted'))
    } catch {
      showToast(t('Could not delete liability. Try again.'), 'error')
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <>
      <Card
        className="balance-sheet"
        title={t('Balance sheet')}
        actions={
          <Button size="sm" variant="soft" icon="plus" onClick={openAdd}>
            {t('Add liability')}
          </Button>
        }
        padded={false}
      >
        <div className="balance-columns">
          <section className="balance-column">
            <header className="balance-column-head">
              <h3>{t('Assets')}</h3>
              <strong className="num"><Money value={totalAssets} /></strong>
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
              return (
                <div className="balance-group" key={section.label}>
                  <header className="balance-group-head">
                    <span>{t(section.label)}</span>
                    <strong className="num"><Money value={sectionTotal} /></strong>
                  </header>
                  <ul className="balance-items">
                    {sectionAssets.map((asset) => {
                      const gain = gainLossOf(
                        asset,
                        asset.priceKind === 'gold' &&
                          asset.shopBuyPrice !== undefined &&
                          asset.quantity !== undefined
                          ? asset.quantity * asset.shopBuyPrice
                          : undefined,
                      )
                      const detail = [
                        t(GROUP_META[asset.group].label),
                        asset.quantity !== undefined
                          ? `${formatNumber(asset.quantity, locale, 4)}${asset.unit ? ` ${asset.unit}` : ''}`
                          : null,
                        asset.note,
                      ].filter(Boolean).join(' · ')
                      return (
                        <li className="balance-item" key={asset.id}>
                          <div className="balance-item-main">
                            <strong>{asset.name}</strong>
                            <small>{detail}</small>
                          </div>
                          <div className="balance-item-value">
                            <Money value={asset.value} />
                            {gain && (
                              <small className={gain.delta >= 0 ? 'pos' : 'neg'}>
                                {formatMoney(gain.delta, locale, { signed: true })}
                                {' · '}
                                {formatPercent(gain.percent, locale)}
                              </small>
                            )}
                          </div>
                        </li>
                      )
                    })}
                  </ul>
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
                          <div className="balance-item-actions">
                            <Badge tone="neutral">{t(label)}</Badge>
                            <button
                              className="icon-btn"
                              type="button"
                              aria-label={t('Edit {name}', { name: liability.name })}
                              title={t('Edit')}
                              onClick={() => openEdit(liability)}
                            >
                              <Icon name="edit" size={16} />
                            </button>
                            <button
                              className="icon-btn danger"
                              type="button"
                              aria-label={t('Delete {name}', { name: liability.name })}
                              title={t('Delete')}
                              onClick={() => setDeleting(liability)}
                            >
                              <Icon name="trash" size={16} />
                            </button>
                          </div>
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

      <LiabilityForm
        key={editing?.id ?? 'new-liability'}
        liability={editing}
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false)
          setEditing(null)
          showToast(t(editing ? 'Liability updated' : 'Liability added'))
        }}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        title={t('Delete liability?')}
        body={<p>{t('Delete {name}? This cannot be undone.', { name: deleting?.name ?? '' })}</p>}
        confirmLabel={t('Delete')}
        cancelLabel={t('Cancel')}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
        busy={deleteBusy}
      />
    </>
  )
}
