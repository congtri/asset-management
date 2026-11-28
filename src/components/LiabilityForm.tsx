import { useState, type FormEvent } from 'react'
import { db } from '../db/db'
import { parseMoneyInput } from '../domain/money'
import { type Liability, type LiabilityTerm } from '../domain/types'
import { useI18n } from '../i18n'
import { Button, Field, Modal } from './ui'

export function LiabilityForm({
  liability,
  open,
  onClose,
  onSaved,
}: {
  liability: Liability | null
  open: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useI18n()
  const [name, setName] = useState(liability?.name ?? '')
  const [term, setTerm] = useState<LiabilityTerm>(liability?.term ?? 'shortTerm')
  const [amount, setAmount] = useState(
    liability ? String(liability.amount) : '',
  )
  const [note, setNote] = useState(liability?.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)

    if (!name.trim()) {
      setError(t('Enter a name.'))
      return
    }

    const parsedAmount = parseMoneyInput(amount)
    if (parsedAmount === null || parsedAmount <= 0) {
      setError(t('Enter an amount greater than zero.'))
      return
    }

    setSaving(true)
    try {
      const now = new Date().toISOString()
      const record: Liability = {
        id: liability?.id ?? crypto.randomUUID(),
        name: name.trim(),
        term,
        amount: parsedAmount,
        createdAt: liability?.createdAt ?? now,
        updatedAt: now,
        ...(note.trim() ? { note: note.trim() } : {}),
      }
      await db.liabilities.put(record)
      onSaved()
    } catch {
      setError(t('Could not save liability. Try again.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      title={t(liability ? 'Edit liability' : 'Add liability')}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button type="submit" form="liability-form" loading={saving}>
            {t('Save liability')}
          </Button>
        </>
      }
    >
      <form id="liability-form" className="form" onSubmit={(event) => void submit(event)}>
        <Field label={t('Name')} htmlFor="liability-name">
          <input
            id="liability-name"
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
          />
        </Field>
        <div className="form-grid">
          <Field label={t('Term')} htmlFor="liability-term">
            <select
              id="liability-term"
              className="input"
              value={term}
              onChange={(event) =>
                setTerm(event.target.value === 'longTerm' ? 'longTerm' : 'shortTerm')
              }
            >
              <option value="shortTerm">{t('Short-term debt')}</option>
              <option value="longTerm">{t('Long-term debt')}</option>
            </select>
          </Field>
          <Field label={t('Amount owed')} htmlFor="liability-amount">
            <input
              id="liability-amount"
              className="input num"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
        </div>
        <Field label={t('Note')} htmlFor="liability-note" hint={t('Optional')}>
          <input
            id="liability-note"
            className="input"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        {error && <p className="form-error">{error}</p>}
      </form>
    </Modal>
  )
}
