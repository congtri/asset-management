import { useState } from 'react'
import { db } from '../db/db'
import { formatMoney } from '../domain/money'
import type { Liability, LiabilityTerm } from '../domain/types'
import { useI18n } from '../i18n'
import { useToast } from './toast'
import { Icon } from './icons'
import { LiabilityForm } from './LiabilityForm'
import { Badge, Button, Card, ConfirmDialog, EmptyState } from './ui'
import { Money } from './Money'

const LIABILITY_TERMS: Array<{ term: LiabilityTerm; label: string }> = [
  { term: 'shortTerm', label: 'Short-term debt' },
  { term: 'longTerm', label: 'Long-term debt' },
]

export function LiabilityManager({ liabilities }: { liabilities: Liability[] }) {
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

  const groups = LIABILITY_TERMS.map(({ term, label }) => ({
    term,
    label,
    items: liabilities.filter((liability) => liability.term === term),
  })).filter((group) => group.items.length > 0)

  return (
    <>
      <Card
        title={t('Liabilities')}
        actions={
          <Button size="sm" variant="soft" icon="plus" onClick={openAdd}>
            {t('Add liability')}
          </Button>
        }
      >
        {liabilities.length === 0 ? (
          <EmptyState
            icon="wallet"
            title={t('No liabilities recorded.')}
            body={t('Add a liability to include it in net worth.')}
          />
        ) : (
          <div className="liability-manager-groups">
            {groups.map(({ term, label, items }) => {
              const total = items.reduce(
                (sum, liability) => sum + Math.round(liability.amount),
                0,
              )
              return (
                <section className="balance-group" key={term}>
                  <header className="balance-group-head">
                    <span>{t(label)}</span>
                    <strong className="num">{formatMoney(total, locale)}</strong>
                  </header>
                  <ul className="balance-items">
                    {items.map((liability) => (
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
                </section>
              )
            })}
          </div>
        )}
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
