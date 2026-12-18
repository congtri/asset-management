import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Icon } from '../components/icons'
import { Money } from '../components/Money'
import { useToast } from '../components/toast'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Modal,
  PageHeader,
} from '../components/ui'
import { db } from '../db/db'
import { parseMoneyInput } from '../domain/money'
import {
  ACTIVITY_META,
  flowsBetween,
  incomeExpenseSummaryOf,
} from '../domain/netWorth'
import {
  formatDate,
  parseIsoDate,
  periodEnd,
  periodLabel,
  periodOfDate,
  periodStart,
  todayIso,
} from '../domain/periods'
import {
  ACTIVITY_TYPES,
  type Activity,
  type ActivityType,
  type Asset,
} from '../domain/types'
import { useI18n } from '../i18n'

type TypeFilter = 'all' | ActivityType
type SurplusScope = 'all' | '1' | '2' | '3' | '4'

function ActivityForm({
  activity,
  assets,
  open,
  onClose,
  onSaved,
}: {
  activity: Activity | null
  assets: Asset[]
  open: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useI18n()
  const [date, setDate] = useState(activity?.date ?? todayIso())
  const [type, setType] = useState<ActivityType>(activity?.type ?? 'expense')
  const [amount, setAmount] = useState(activity ? String(activity.amount) : '')
  const [assetId, setAssetId] = useState(activity?.assetId ?? '')
  const [note, setNote] = useState(activity?.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const hint =
    type === 'interestPaid'
      ? t('Subtracted from savings in the net-worth bridge.')
      : type === 'principalRepaid'
        ? t('Memo only. Principal repaid does not change net worth.')
        : type === 'dividend' || type === 'interestReceived'
          ? t('Added to the bridge as dividends and interest.')
          : undefined

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    const parsed = parseMoneyInput(amount)
    if (parsed === null || parsed <= 0) {
      setError(t('Enter an amount greater than zero.'))
      return
    }
    if (!date) {
      setError(t('Choose a date.'))
      return
    }
    setSaving(true)
    try {
      const now = new Date().toISOString()
      const record: Activity = {
        id: activity?.id ?? crypto.randomUUID(),
        date,
        type,
        amount: parsed,
        createdAt: activity?.createdAt ?? now,
        ...(assetId ? { assetId } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      }
      await db.activities.put(record)
      onSaved()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      title={t(activity ? 'Edit activity' : 'Add activity')}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button type="submit" form="activity-form" loading={saving}>
            {t('Save activity')}
          </Button>
        </>
      }
    >
      <form id="activity-form" className="form" onSubmit={submit}>
        <div className="form-grid">
          <Field label={t('Date')} htmlFor="activity-date">
            <input
              id="activity-date"
              type="date"
              className="input"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </Field>
          <Field label={t('Type')} htmlFor="activity-type">
            <select
              id="activity-type"
              className="input"
              value={type}
              onChange={(event) => setType(event.target.value as ActivityType)}
            >
              {ACTIVITY_TYPES.map((item) => (
                <option key={item} value={item}>
                  {t(ACTIVITY_META[item].label)}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field
          label={t('Amount')}
          htmlFor="activity-amount"
          hint={hint ?? t('Amount in VND. You can type 1.5tr or 2,5 tỷ.')}
        >
          <input
            id="activity-amount"
            className="input num"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="10,000,000"
            autoFocus
          />
        </Field>

        <div className="form-grid">
          <Field label={t('Linked asset')} htmlFor="activity-asset" hint={t('Optional')}>
            <select
              id="activity-asset"
              className="input"
              value={assetId}
              onChange={(event) => setAssetId(event.target.value)}
            >
              <option value="">{t('No linked asset')}</option>
              {assets.map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.name}
                  {asset.archived ? ` (${t('Archived')})` : ''}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Note')} htmlFor="activity-note" hint={t('Optional')}>
            <input
              id="activity-note"
              className="input"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={t('e.g. Salary, rent, groceries')}
            />
          </Field>
        </div>

        {error && <p className="form-error">{error}</p>}
      </form>
    </Modal>
  )
}

export function ActivityPage() {
  const { t, locale } = useI18n()
  const { showToast } = useToast()
  const activities = useLiveQuery(() => db.activities.toArray(), [], [])
  const assets = useLiveQuery(() => db.assets.toArray(), [], [])
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [periodFilter, setPeriodFilter] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Activity | null>(null)
  const [deleting, setDeleting] = useState<Activity | null>(null)
  const [deletingBusy, setDeletingBusy] = useState(false)
  const [surplusYear, setSurplusYear] = useState('')
  const [surplusScope, setSurplusScope] = useState<SurplusScope>('all')

  const assetName = (id: string | undefined): string =>
    id ? (assets.find((asset) => asset.id === id)?.name ?? '') : ''

  const periods = Array.from(new Set(activities.map((activity) => periodOfDate(activity.date))))
    .sort()
    .reverse()

  const normalizedQuery = query.trim().toLowerCase()
  const filtered = activities
    .filter((activity) => typeFilter === 'all' || activity.type === typeFilter)
    .filter(
      (activity) => periodFilter === 'all' || periodOfDate(activity.date) === periodFilter,
    )
    .filter((activity) => {
      if (!normalizedQuery) return true
      const haystack = [
        activity.note ?? '',
        assetName(activity.assetId),
        t(ACTIVITY_META[activity.type].label),
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(normalizedQuery)
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))

  const flows = flowsBetween(filtered, '0000-01-01', '9999-12-31')

  const years = Array.from(
    new Set(activities.map((activity) => activity.date.slice(0, 4))),
  ).sort().reverse()
  const activeYear =
    surplusYear && years.includes(surplusYear)
      ? surplusYear
      : (years[0] ?? todayIso().slice(0, 4))
  const surplusPeriod =
    surplusScope === 'all' ? null : `${activeYear}-Q${surplusScope}`
  const surplusStart = surplusPeriod
    ? periodStart(surplusPeriod)
    : `${activeYear}-01-01`
  const surplusEnd = surplusPeriod
    ? periodEnd(surplusPeriod)
    : `${activeYear}-12-31`
  const periodSummary = incomeExpenseSummaryOf(
    flowsBetween(activities, surplusStart, surplusEnd),
  )

  const months = new Map<string, Activity[]>()
  for (const activity of filtered) {
    const key = activity.date.slice(0, 7)
    const list = months.get(key)
    if (list) list.push(activity)
    else months.set(key, [activity])
  }
  const monthKeys = Array.from(months.keys()).sort().reverse()

  const openAdd = () => {
    setEditing(null)
    setFormOpen(true)
  }

  const openEdit = (activity: Activity) => {
    setEditing(activity)
    setFormOpen(true)
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setDeletingBusy(true)
    try {
      await db.activities.delete(deleting.id)
      setDeleting(null)
      showToast(t('Activity deleted'))
    } finally {
      setDeletingBusy(false)
    }
  }

  const hasFilters = typeFilter !== 'all' || periodFilter !== 'all' || normalizedQuery !== ''

  return (
    <>
      <PageHeader
        title={t('Activity')}
        subtitle={t('Income, expenses, interest and dividends that explain the change.')}
        actions={
          <Button icon="plus" onClick={openAdd}>
            {t('Add activity')}
          </Button>
        }
      />

      {activities.length === 0 ? (
        <Card>
          <EmptyState
            icon="pulse"
            title={t('No activity yet')}
            body={t(
              'Record income, expenses, interest paid and dividends to see the net-worth bridge.',
            )}
            action={
              <Button icon="plus" onClick={openAdd}>
                {t('Add activity')}
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <div className="stat-row">
            <div className="stat-chip">
              <span>{t('Income')}</span>
              <Money value={flows.income} />
            </div>
            <div className="stat-chip">
              <span>{t('Expenses')}</span>
              <Money value={flows.expenses} />
            </div>
            <div className="stat-chip">
              <span>{t('Dividends and interest')}</span>
              <Money value={flows.passiveIncome} />
            </div>
            <div className="stat-chip">
              <span>{t('Principal repaid')}</span>
              <Money value={flows.principalRepaid} />
            </div>
          </div>

          <div className="filters">
            <div className="search-wrap">
              <Icon name="search" size={18} />
              <input
                className="input"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('Search activity')}
                aria-label={t('Search activity')}
              />
            </div>
            <select
              className="input"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value as TypeFilter)}
              aria-label={t('Filter by type')}
            >
              <option value="all">{t('All types')}</option>
              {ACTIVITY_TYPES.map((item) => (
                <option key={item} value={item}>
                  {t(ACTIVITY_META[item].label)}
                </option>
              ))}
            </select>
            <select
              className="input"
              value={periodFilter}
              onChange={(event) => setPeriodFilter(event.target.value)}
              aria-label={t('Filter by period')}
            >
              <option value="all">{t('All time')}</option>
              {periods.map((period) => (
                <option key={period} value={period}>
                  {periodLabel(period, locale)}
                </option>
              ))}
            </select>
          </div>

          <Card
            className="activity-surplus-card"
            title={t('Income-expense surplus')}
            subtitle={
              surplusPeriod
                ? periodLabel(surplusPeriod, locale)
                : t('Year {year}', { year: activeYear })
            }
          >
            <div className="activity-surplus-controls">
              <Field label={t('Year')} htmlFor="activity-surplus-year">
                <select
                  id="activity-surplus-year"
                  className="input"
                  value={activeYear}
                  onChange={(event) => setSurplusYear(event.target.value)}
                >
                  {years.length === 0 ? (
                    <option value={activeYear}>{activeYear}</option>
                  ) : (
                    years.map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))
                  )}
                </select>
              </Field>
              <Field label={t('Period')} htmlFor="activity-surplus-scope">
                <select
                  id="activity-surplus-scope"
                  className="input"
                  value={surplusScope}
                  onChange={(event) =>
                    setSurplusScope(event.target.value as SurplusScope)
                  }
                >
                  <option value="all">{t('All year')}</option>
                  {([1, 2, 3, 4] as const).map((quarter) => (
                    <option key={quarter} value={String(quarter)}>
                      {t('Quarter {number}', { number: quarter })}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="activity-surplus-summary">
              <div>
                <span>{t('Total income')}</span>
                <Money value={periodSummary.totalIncome} className="pos" />
              </div>
              <div>
                <span>{t('Total expenses')}</span>
                <Money value={periodSummary.totalExpenses} className="neg" />
              </div>
              <div className="is-strong">
                <span>{t('Income-expense surplus')}</span>
                <Money
                  value={periodSummary.netCashFlow}
                  signed
                  className={
                    periodSummary.netCashFlow > 0
                      ? 'pos'
                      : periodSummary.netCashFlow < 0
                        ? 'neg'
                        : ''
                  }
                />
              </div>
            </div>
          </Card>

          {filtered.length === 0 ? (
            <Card>
              <EmptyState
                icon="search"
                title={t('No matching activity')}
                body={t('Try a different search, type or period.')}
                action={
                  hasFilters ? (
                    <Button
                      variant="soft"
                      onClick={() => {
                        setTypeFilter('all')
                        setPeriodFilter('all')
                        setQuery('')
                      }}
                    >
                      {t('Clear filters')}
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            monthKeys.map((key) => {
              const items = months.get(key) ?? []
              const monthDate = parseIsoDate(`${key}-01`)
              const monthLabel = new Intl.DateTimeFormat('vi-VN', {
                month: 'long',
                year: 'numeric',
              }).format(monthDate)
              const monthSummary = incomeExpenseSummaryOf(
                flowsBetween(items, '0000-01-01', '9999-12-31'),
              )
              return (
                <Card
                  key={key}
                  title={monthLabel}
                  subtitle={t('{count} entries', { count: items.length })}
                  padded={false}
                  className="activity-card"
                >
                  <div className="activity-month-summary">
                    <span>{t('Income-expense surplus')}</span>
                    <Money
                      value={monthSummary.netCashFlow}
                      signed
                      className={
                        monthSummary.netCashFlow > 0
                          ? 'pos'
                          : monthSummary.netCashFlow < 0
                            ? 'neg'
                            : ''
                      }
                    />
                  </div>
                  <ul className="activity-list">
                    {items.map((activity) => {
                      const meta = ACTIVITY_META[activity.type]
                      const date = parseIsoDate(activity.date)
                      const weekday = new Intl.DateTimeFormat('vi-VN', {
                        weekday: 'short',
                      }).format(date)
                      const linked = assetName(activity.assetId)
                      return (
                        <li key={activity.id} className="activity-row">
                          <div className="activity-date" aria-label={formatDate(activity.date, locale)}>
                            <span className="num">{date.getDate()}</span>
                            <small>{weekday}</small>
                          </div>
                          <div className="activity-main">
                            <span className="activity-type">
                              {t(meta.label)}
                              {activity.type === 'principalRepaid' && (
                                <Badge tone="info">{t('Memo')}</Badge>
                              )}
                            </span>
                            <small>
                              {linked}
                              {linked && activity.note ? ' · ' : ''}
                              {activity.note ?? ''}
                            </small>
                          </div>
                          <div className="activity-amount">
                            <Money
                              value={activity.amount * meta.sign}
                              signed={meta.sign !== 0}
                              className={meta.sign < 0 ? 'neg' : meta.sign > 0 ? 'pos' : ''}
                            />
                          </div>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => openEdit(activity)}
                              aria-label={t('Edit activity')}
                              title={t('Edit')}
                            >
                              <Icon name="edit" size={18} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => setDeleting(activity)}
                              aria-label={t('Delete activity')}
                              title={t('Delete')}
                            >
                              <Icon name="trash" size={18} />
                            </button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </Card>
              )
            })
          )}
        </>
      )}

      {formOpen && (
        <ActivityForm
          key={editing?.id ?? 'new'}
          activity={editing}
          assets={assets}
          open={formOpen}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false)
            showToast(t(editing ? 'Activity updated' : 'Activity added'))
          }}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        title={t('Delete activity?')}
        body={
          <p>
            {t('This removes the entry from reports and the net-worth bridge.')}
          </p>
        }
        confirmLabel={t('Delete')}
        cancelLabel={t('Cancel')}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
        busy={deletingBusy}
      />
    </>
  )
}
