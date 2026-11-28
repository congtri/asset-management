import { useState, type FormEvent } from 'react'
import { db } from '../db/db'
import { formatMoney, parseMoneyInput } from '../domain/money'
import { emptyGroups } from '../domain/netWorth'
import { periodFromParts, periodLabel } from '../domain/periods'
import {
  ASSET_GROUPS,
  GROUP_META,
  type AssetGroup,
  type Snapshot,
} from '../domain/types'
import { useI18n } from '../i18n'
import { Button, Field, Modal } from './ui'

function parsePeriod(period: string): { year: number; quarter: number } {
  return {
    year: Number(period.slice(0, 4)),
    quarter: Number(period.slice(6, 7)),
  }
}

export function SnapshotForm({
  snapshot,
  snapshots,
  open,
  onClose,
  onSaved,
}: {
  snapshot: Snapshot | null
  snapshots: Snapshot[]
  open: boolean
  onClose: () => void
  onSaved: (period: string) => void
}) {
  const { t, locale } = useI18n()
  const now = new Date()
  const initial = snapshot ? parsePeriod(snapshot.period) : null
  const [year, setYear] = useState(initial?.year ?? now.getFullYear())
  const [quarter, setQuarter] = useState(initial?.quarter ?? Math.floor(now.getMonth() / 3) + 1)
  const [groups, setGroups] = useState<Record<AssetGroup, string>>(() =>
    Object.fromEntries(
      ASSET_GROUPS.map((group) => [
        group,
        snapshot && snapshot.groups[group] ? String(snapshot.groups[group]) : '',
      ]),
    ) as Record<AssetGroup, string>,
  )
  const [note, setNote] = useState(snapshot?.note ?? '')
  const [liabilityAmount, setLiabilityAmount] = useState(
    snapshot?.liabilities ? String(snapshot.liabilities) : '',
  )
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const yearOptions = Array.from(
    new Set([
      ...Array.from({ length: 12 }, (_, index) => now.getFullYear() - index),
      now.getFullYear() + 1,
      ...(initial ? [initial.year] : []),
    ]),
  ).sort((a, b) => b - a)

  const period = periodFromParts(year, quarter)
  const collision = snapshots.find(
    (item) => item.period === period && item.id !== snapshot?.id,
  )

  const assetTotal = ASSET_GROUPS.reduce((sum, group) => {
    const parsed = parseMoneyInput(groups[group])
    return sum + (parsed ?? 0)
  }, 0)
  const parsedLiabilities = liabilityAmount.trim() ? parseMoneyInput(liabilityAmount) : 0
  const preview = assetTotal - (parsedLiabilities ?? 0)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)

    if (collision) {
      setError(t('A snapshot for this period already exists.'))
      return
    }

    const values = emptyGroups()
    for (const group of ASSET_GROUPS) {
      const raw = groups[group].trim()
      if (!raw) continue
      const parsed = parseMoneyInput(raw)
      if (parsed === null) {
        setError(t('Enter a valid amount for {group}.', { group: t(GROUP_META[group].label) }))
        return
      }
      values[group] = parsed
    }

    const totalAssets = ASSET_GROUPS.reduce((sum, group) => sum + values[group], 0)
    if (totalAssets <= 0) {
      setError(t('Enter at least one group total.'))
      return
    }

    const liabilities = liabilityAmount.trim() ? parseMoneyInput(liabilityAmount) : 0
    if (liabilities === null || liabilities < 0) {
      setError(t('Enter a valid liability amount.'))
      return
    }

    setSaving(true)
    try {
      const record: Snapshot = {
        id: snapshot?.id ?? crypto.randomUUID(),
        period,
        groups: values,
        liabilities,
        total: totalAssets - liabilities,
        origin: 'manual',
        createdAt: snapshot?.createdAt ?? new Date().toISOString(),
        ...(note.trim() ? { note: note.trim() } : {}),
      }
      await db.snapshots.put(record)
      onSaved(period)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      title={t(snapshot ? 'Edit snapshot' : 'Add past period')}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button type="submit" form="snapshot-form" loading={saving}>
            {t('Save snapshot')}
          </Button>
        </>
      }
    >
      <form id="snapshot-form" className="form" onSubmit={submit}>
        <div className="form-grid">
          <Field label={t('Year')} htmlFor="snapshot-year">
            <select
              id="snapshot-year"
              className="input"
              value={year}
              onChange={(event) => setYear(Number(event.target.value))}
            >
              {yearOptions.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Quarter')} htmlFor="snapshot-quarter">
            <select
              id="snapshot-quarter"
              className="input"
              value={quarter}
              onChange={(event) => setQuarter(Number(event.target.value))}
            >
              {[1, 2, 3, 4].map((item) => (
                <option key={item} value={item}>
                  {t('Quarter {number}', { number: item })}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <p className="muted small">
          {t('Period')}: <strong>{periodLabel(period, locale)}</strong>
          {collision ? ` · ${t('A snapshot for this period already exists.')}` : ''}
        </p>

        <div className="snapshot-groups">
          {ASSET_GROUPS.map((group) => (
            <Field key={group} label={
              <span className="group-title">
                <span
                  className="legend-dot"
                  style={{ background: GROUP_META[group].color }}
                  aria-hidden="true"
                />
                {t(GROUP_META[group].label)}
              </span>
            } htmlFor={`snapshot-${group}`}>
              <input
                id={`snapshot-${group}`}
                className="input num"
                inputMode="decimal"
                value={groups[group]}
                onChange={(event) =>
                  setGroups((current) => ({ ...current, [group]: event.target.value }))
                }
                placeholder="0"
              />
            </Field>
          ))}
        </div>

        <Field label={t('Total liabilities')} htmlFor="snapshot-liabilities" hint={t('Optional')}>
          <input
            id="snapshot-liabilities"
            className="input num"
            inputMode="decimal"
            value={liabilityAmount}
            onChange={(event) => setLiabilityAmount(event.target.value)}
            placeholder="0"
          />
        </Field>

        <div className="snapshot-total">
          <span>{t('Total net worth')}</span>
          <strong className="num">{formatMoney(preview, locale)}</strong>
        </div>

        <Field label={t('Note')} htmlFor="snapshot-note" hint={t('Optional')}>
          <input
            id="snapshot-note"
            className="input"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t('e.g. Reconstructed from the 2025 workbook')}
          />
        </Field>

        {error && <p className="form-error">{error}</p>}
      </form>
    </Modal>
  )
}
