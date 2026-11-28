import { useEffect, useState, type FormEvent } from 'react'
import { db } from '../db/db'
import { buildSnapshot, totalLiabilitiesOf } from '../domain/netWorth'
import { formatDate, isValidIsoDate, todayIso } from '../domain/periods'
import type { Asset, Liability } from '../domain/types'
import { useI18n } from '../i18n'
import { useToast } from './toast'
import { Button, ConfirmDialog, Field, Modal } from './ui'

export function CaptureSnapshotDialog({
  assets,
  liabilities,
  snapshots,
  open,
  onClose,
  onCaptured,
}: {
  assets: Asset[]
  liabilities: Liability[]
  snapshots: Array<{ id: string; period: string; createdAt: string }>
  open: boolean
  onClose: () => void
  onCaptured: (date: string) => void
}) {
  const { t, locale } = useI18n()
  const { showToast } = useToast()
  const [date, setDate] = useState(todayIso())
  const [error, setError] = useState<string | null>(null)
  const [replacing, setReplacing] = useState(false)
  const [saving, setSaving] = useState(false)
  const maximumDate = todayIso()
  const existing = snapshots.find((snapshot) => snapshot.period === date)

  useEffect(() => {
    if (!open) return
    setDate(todayIso())
    setError(null)
    setReplacing(false)
  }, [open])

  const save = async () => {
    if (!isValidIsoDate(date) || date > maximumDate) {
      setError(t('Choose a valid date up to today.'))
      setReplacing(false)
      return
    }

    setSaving(true)
    try {
      const current = snapshots.find((snapshot) => snapshot.period === date)
      const snapshot = buildSnapshot(assets, date, 'captured', {
        liabilities: totalLiabilitiesOf(liabilities),
      })
      await db.snapshots.put({
        ...snapshot,
        id: current?.id ?? snapshot.id,
        createdAt: current?.createdAt ?? snapshot.createdAt,
      })
      setReplacing(false)
      onCaptured(date)
      showToast(t('Snapshot saved for {date}', { date: formatDate(date, locale) }))
    } catch {
      setReplacing(false)
      setError(t('Could not save snapshot. Try again.'))
    } finally {
      setSaving(false)
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!isValidIsoDate(date) || date > maximumDate) {
      setError(t('Choose a valid date up to today.'))
      return
    }
    if (existing) {
      setReplacing(true)
      return
    }
    void save()
  }

  return (
    <>
      <Modal
        open={open}
        title={t('Capture by date')}
        onClose={onClose}
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button type="submit" form="capture-snapshot-form" loading={saving}>
              {t('Save snapshot')}
            </Button>
          </>
        }
      >
        <form id="capture-snapshot-form" className="form" onSubmit={submit}>
          <Field
            label={t('Snapshot date')}
            htmlFor="snapshot-date"
            hint={t('Current asset and liability values will be saved for this date.')}
          >
            <input
              id="snapshot-date"
              className="input"
              type="date"
              max={maximumDate}
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
              autoFocus
            />
          </Field>
          {error && <p className="form-error">{error}</p>}
        </form>
      </Modal>
      <ConfirmDialog
        open={replacing}
        title={t('Replace snapshot?')}
        body={
          <p>
            {t('A snapshot for {date} already exists. Replace it with the current live values?', {
              date: formatDate(date, locale),
            })}
          </p>
        }
        confirmLabel={t('Replace')}
        cancelLabel={t('Cancel')}
        onConfirm={() => void save()}
        onClose={() => setReplacing(false)}
        busy={saving}
        danger={false}
      />
    </>
  )
}
