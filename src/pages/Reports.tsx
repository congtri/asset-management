import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { AllocationChart, TrendChart } from '../components/charts'
import { BalanceSheet } from '../components/BalanceSheet'
import { CaptureSnapshotDialog } from '../components/CaptureSnapshotDialog'
import { Icon } from '../components/icons'
import { Money } from '../components/Money'
import { ExportPdfDialog } from '../components/ExportPdfDialog'
import { SnapshotForm } from '../components/SnapshotForm'
import { useToast } from '../components/toast'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  InlineNotice,
  PageHeader,
} from '../components/ui'
import { db } from '../db/db'
import { formatMoney, formatPercent } from '../domain/money'
import {
  allocationOf,
  buildBridge,
  buildSnapshot,
  flowsBetween,
  incomeExpenseSummaryOf,
  previousSnapshot,
  snapshotAssetsTotal,
  snapshotComparisons,
  snapshotFlowRange,
  snapshotTotal,
  sortSnapshots,
  totalLiabilitiesOf,
} from '../domain/netWorth'
import {
  currentPeriod,
  formatDateTime,
  periodLabel,
  snapshotLabel,
} from '../domain/periods'
import {
  ASSET_GROUPS,
  GROUP_META,
  type Asset,
  type Liability,
  type Locale,
  type Snapshot,
} from '../domain/types'
import { useI18n } from '../i18n'

function BridgeRow({
  label,
  value,
  locale,
  strong = false,
  memo = false,
}: {
  label: string
  value: number | null
  locale: Locale
  strong?: boolean
  memo?: boolean
}) {
  const { t } = useI18n()
  const tone = value === null || value === 0 ? '' : value > 0 ? 'pos' : 'neg'
  return (
    <div className={`bridge-row ${strong ? 'is-strong' : ''}`.trim()}>
      <span className="bridge-label">
        {label}
        {memo && <Badge tone="info">{t('Memo')}</Badge>}
      </span>
      <span className={`num ${tone}`.trim()}>
        {value === null ? '—' : formatMoney(value, locale, { signed: true })}
      </span>
    </div>
  )
}

export function ReportsPage() {
  const { t, locale } = useI18n()
  const { showToast } = useToast()
  const snapshots = useLiveQuery(() => db.snapshots.toArray(), [], [])
  const activities = useLiveQuery(() => db.activities.toArray(), [], [])
  const assets = useLiveQuery(() => db.assets.toArray(), [], [])
  const liabilities = useLiveQuery(() => db.liabilities.toArray(), [], [])
  const [snapshotsExpanded, setSnapshotsExpanded] = useState(false)
  const [selectedPeriod, setSelectedPeriod] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Snapshot | null>(null)
  const [deleting, setDeleting] = useState<Snapshot | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [replaceOpen, setReplaceOpen] = useState(false)
  const [capturing, setCapturing] = useState(false)
  const [dateCaptureOpen, setDateCaptureOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)

  const sortedDesc = sortSnapshots(snapshots).reverse()
  const effectivePeriod =
    selectedPeriod && snapshots.some((snapshot) => snapshot.period === selectedPeriod)
      ? selectedPeriod
      : (sortedDesc[0]?.period ?? null)
  const selected = effectivePeriod
    ? (snapshots.find((snapshot) => snapshot.period === effectivePeriod) ?? null)
    : null
  const previous = selected ? previousSnapshot(snapshots, selected.period) : undefined
  const flowRange = selected ? snapshotFlowRange(selected, previous) : null
  const flows = flowRange
    ? flowsBetween(activities, flowRange.start, flowRange.end)
    : null
  const bridge =
    selected && flows
      ? buildBridge(previous ? snapshotTotal(previous) : null, snapshotTotal(selected), flows)
      : null
  const surplus = flows ? incomeExpenseSummaryOf(flows).netCashFlow : 0
  const valuationAndOther =
    bridge?.change == null ? null : bridge.change - surplus
  const reportAssets: Asset[] = selected
    ? ASSET_GROUPS.filter((group) => (selected.groups[group] ?? 0) !== 0).map(
        (group) => ({
          id: `report-asset-${selected.id}-${group}`,
          name: t(GROUP_META[group].label),
          group,
          value: selected.groups[group] ?? 0,
          archived: false,
          createdAt: selected.createdAt,
          updatedAt: selected.createdAt,
        }),
      )
    : []
  const reportLiabilities: Liability[] =
    selected && (selected.liabilities ?? 0) > 0
      ? [
          {
            id: `report-liability-${selected.id}`,
            name: t('Liabilities'),
            term: 'shortTerm',
            amount: selected.liabilities ?? 0,
            createdAt: selected.createdAt,
            updatedAt: selected.createdAt,
          },
        ]
      : []
  const allocation = selected
    ? allocationOf({ total: snapshotAssetsTotal(selected), groups: selected.groups })
    : []
  const changeFraction =
    bridge?.change != null && previous && snapshotTotal(previous) !== 0
      ? bridge.change / snapshotTotal(previous)
      : null
  const comparisons = selected ? snapshotComparisons(snapshots, selected) : undefined

  const current = currentPeriod()
  const currentSnapshot = snapshots.find((snapshot) => snapshot.period === current)

  const capture = async () => {
    setCapturing(true)
    try {
      const snapshot = buildSnapshot(assets, current, 'captured', {
        liabilities: totalLiabilitiesOf(liabilities),
      })
      await db.snapshots.put({
        ...snapshot,
        id: currentSnapshot?.id ?? snapshot.id,
        createdAt: currentSnapshot?.createdAt ?? snapshot.createdAt,
      })
      setSelectedPeriod(current)
      setReplaceOpen(false)
      showToast(t('Snapshot captured for {period}', { period: periodLabel(current, locale) }))
    } finally {
      setCapturing(false)
    }
  }

  const requestCapture = () => {
    if (currentSnapshot) setReplaceOpen(true)
    else void capture()
  }

  const openAdd = () => {
    setEditing(null)
    setFormOpen(true)
  }

  const openEdit = (snapshot: Snapshot) => {
    setEditing(snapshot)
    setFormOpen(true)
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      await db.snapshots.delete(deleting.id)
      if (selectedPeriod === deleting.period) setSelectedPeriod(null)
      setDeleting(null)
      showToast(t('Snapshot deleted'))
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title={t('Reports')}
        subtitle={t('Snapshots by date, allocation and the net-worth bridge.')}
        actions={
          <div className="report-header-actions">
            <Button variant="soft" icon="plus" onClick={openAdd}>
              {t('Add past period')}
            </Button>
            <Button variant="soft" icon="download" onClick={() => setExportOpen(true)}>
              {t('Export PDF')}
            </Button>
            <Button
              variant="soft"
              icon="calendar"
              onClick={() => setDateCaptureOpen(true)}
            >
              {t('Capture by date')}
            </Button>
            <Button icon={currentSnapshot ? 'refresh' : 'check'} onClick={requestCapture}>
              {t(currentSnapshot ? 'Update current quarter' : 'Capture current quarter')}
            </Button>
          </div>
        }
      />

      {snapshots.length === 0 ? (
        <Card>
          <EmptyState
            icon="chart"
            title={t('No snapshots yet')}
            body={t(
              'Capture your current assets for a specific date, save this quarter, or add past periods from your spreadsheet.',
            )}
            action={
              <div className="report-empty-actions">
                <Button
                  variant="soft"
                  icon="calendar"
                  onClick={() => setDateCaptureOpen(true)}
                >
                  {t('Capture by date')}
                </Button>
                <Button icon="check" onClick={requestCapture}>
                  {t('Capture current quarter')}
                </Button>
                <Button variant="soft" icon="plus" onClick={openAdd}>
                  {t('Add past period')}
                </Button>
              </div>
            }
          />
        </Card>
      ) : (
        <>
          <div className="report-period-picker">
            <Field label={t('Period')} htmlFor="report-period">
              <select
                id="report-period"
                className="input"
                value={selected?.period ?? ''}
                onChange={(event) => setSelectedPeriod(event.target.value)}
              >
                {sortedDesc.map((snapshot) => (
                  <option key={snapshot.id} value={snapshot.period}>
                    {snapshotLabel(snapshot.period, locale)}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {selected && bridge && flows && (
            <>
              <section className="report-hero card">
                <div className="report-total">
                  <p className="eyebrow">{snapshotLabel(selected.period, locale)}</p>
                  <Money value={snapshotTotal(selected)} className="report-value" />
                  <div className="report-meta">
                    <Badge tone={selected.origin === 'captured' ? 'accent' : 'gold'}>
                      {t(selected.origin === 'captured' ? 'Captured' : 'Manual')}
                    </Badge>
                    <span className="muted small">
                      {t(selected.origin === 'captured' ? 'From live data' : 'Typed in')}
                      {' · '}
                      {formatDateTime(selected.createdAt, locale)}
                    </span>
                  </div>
                  {selected.note && <p className="report-note">{selected.note}</p>}
                </div>
                <div className="report-change">
                  <span className="muted small">
                    {previous
                      ? t('Change from {period}', {
                          period: snapshotLabel(previous.period, locale),
                        })
                      : t('No previous period')}
                  </span>
                  {bridge.change !== null ? (
                    <div className={`delta ${bridge.change >= 0 ? 'is-up' : 'is-down'}`}>
                      <span className="delta-amount">
                        {bridge.change >= 0 ? '+' : '−'}
                        <Money value={Math.abs(bridge.change)} />
                        {changeFraction !== null && (
                          <span className="delta-percent">
                            ({formatPercent(Math.abs(changeFraction), locale)})
                          </span>
                        )}
                      </span>
                    </div>
                  ) : (
                    <span className="muted">{t('First recorded period')}</span>
                  )}
                </div>
                <div className="row-actions report-actions">
                  {selected.origin === 'manual' && (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => openEdit(selected)}
                      aria-label={t('Edit snapshot')}
                      title={t('Edit')}
                    >
                      <Icon name="edit" size={18} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setDeleting(selected)}
                    aria-label={t('Delete snapshot')}
                    title={t('Delete')}
                  >
                    <Icon name="trash" size={18} />
                  </button>
                </div>
              </section>

              <div className="two-col report-bridge-grid">
                <Card
                  className="report-bridge-card"
                  title={t('Net worth bridge')}
                  subtitle={snapshotLabel(selected.period, locale)}
                >
                  {previous ? null : (
                    <InlineNotice tone="info">
                      {t('First recorded period — there is no previous total to compare yet.')}
                    </InlineNotice>
                  )}
                  <div className="bridge">
                    <BridgeRow label={t('Income')} value={flows.income} locale={locale} />
                    <BridgeRow
                      label={t('Expenses')}
                      value={-flows.expenses}
                      locale={locale}
                    />
                    <BridgeRow
                      label={t('Interest paid')}
                      value={-flows.interestPaid}
                      locale={locale}
                    />
                    <BridgeRow
                      label={t('Income-expense surplus')}
                      value={surplus}
                      locale={locale}
                      strong
                    />
                    <BridgeRow
                      label={t('Dividends and interest')}
                      value={flows.passiveIncome}
                      locale={locale}
                    />
                    <BridgeRow
                      label={t('Valuation and other')}
                      value={valuationAndOther}
                      locale={locale}
                      strong
                    />
                    <div className="bridge-bottom">
                      <div className="bridge-divider" />
                      <BridgeRow
                        label={t('Change in net worth')}
                        value={bridge.change}
                        locale={locale}
                        strong
                      />
                      <BridgeRow
                        label={t('Principal repaid')}
                        value={flows.principalRepaid}
                        locale={locale}
                        memo
                      />
                      <p className="bridge-note">
                        {t(
                          'Surplus = total income − total expenses. Valuation and other is the residual. Principal repaid is a memo because it does not change net worth.',
                        )}
                      </p>
                    </div>
                  </div>
                </Card>

                <Card
                  title={t('Allocation')}
                  subtitle={t('Shares use this period own total')}
                >
                  <AllocationChart
                    slices={allocation}
                    total={snapshotAssetsTotal(selected)}
                    showZero
                  />
                </Card>
              </div>

              <BalanceSheet
                assets={reportAssets}
                liabilities={reportLiabilities}
                totalAssets={snapshotAssetsTotal(selected)}
                totalLiabilities={selected.liabilities ?? 0}
                netWorth={snapshotTotal(selected)}
                subtitle={snapshotLabel(selected.period, locale)}
                comparisons={comparisons}
                variant="categories"
              />
            </>
          )}

          <Card title={t('Trend')} subtitle={t('Asset composition across snapshots')}>
            <TrendChart snapshots={snapshots} />
          </Card>

          <Card
            title={t('All snapshots')}
            padded={false}
            className={`report-snapshots ${snapshotsExpanded ? '' : 'is-collapsed'}`}
            actions={
              <Button
                variant="soft"
                size="sm"
                aria-expanded={snapshotsExpanded}
                aria-controls="report-snapshots-content"
                onClick={() => setSnapshotsExpanded((expanded) => !expanded)}
              >
                {t(snapshotsExpanded ? 'Hide snapshots' : 'Show snapshots')}
              </Button>
            }
          >
            <div id="report-snapshots-content" hidden={!snapshotsExpanded}>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t('Date or period')}</th>
                      <th className="right">{t('Net worth')}</th>
                      <th className="right">{t('Change')}</th>
                      <th>{t('Origin')}</th>
                      <th>{t('Note')}</th>
                      <th aria-label={t('Actions')} />
                    </tr>
                  </thead>
                  <tbody>
                    {sortedDesc.map((snapshot) => {
                      const prev = previousSnapshot(snapshots, snapshot.period)
                      const delta = prev
                        ? snapshotTotal(snapshot) - snapshotTotal(prev)
                        : null
                      return (
                        <tr key={snapshot.id}>
                          <td>
                            <button
                              type="button"
                              className="linkish"
                              onClick={() => setSelectedPeriod(snapshot.period)}
                            >
                              {snapshotLabel(snapshot.period, locale)}
                            </button>
                          </td>
                          <td className="right">
                            <Money value={snapshotTotal(snapshot)} />
                          </td>
                          <td className="right">
                            {delta === null ? (
                              <span className="muted">—</span>
                            ) : (
                              <Money
                                value={delta}
                                signed
                                className={delta >= 0 ? 'pos' : 'neg'}
                              />
                            )}
                          </td>
                          <td>
                            <Badge
                              tone={snapshot.origin === 'captured' ? 'accent' : 'gold'}
                            >
                              {t(snapshot.origin === 'captured' ? 'Captured' : 'Manual')}
                            </Badge>
                          </td>
                          <td className="note-cell">{snapshot.note ?? ''}</td>
                          <td>
                            <div className="row-actions">
                              {snapshot.origin === 'manual' && (
                                <button
                                  type="button"
                                  className="icon-btn"
                                  onClick={() => openEdit(snapshot)}
                                  aria-label={t('Edit snapshot')}
                                  title={t('Edit')}
                                >
                                  <Icon name="edit" size={17} />
                                </button>
                              )}
                              <button
                                type="button"
                                className="icon-btn"
                                onClick={() => setDeleting(snapshot)}
                                aria-label={t('Delete snapshot')}
                                title={t('Delete')}
                              >
                                <Icon name="trash" size={17} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </Card>
        </>
      )}

      {formOpen && (
        <SnapshotForm
          key={editing?.id ?? 'new'}
          snapshot={editing}
          snapshots={snapshots}
          open={formOpen}
          onClose={() => setFormOpen(false)}
          onSaved={(period) => {
            setFormOpen(false)
            setSelectedPeriod(period)
            showToast(t('Snapshot saved for {period}', { period: snapshotLabel(period, locale) }))
          }}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        title={t('Delete snapshot?')}
        body={<p>{t('This removes the snapshot and its bridge from reports.')}</p>}
        confirmLabel={t('Delete')}
        cancelLabel={t('Cancel')}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
        busy={deleteBusy}
      />

      <ConfirmDialog
        open={replaceOpen}
        title={t('Replace snapshot?')}
        body={
          <p>
            {t(
              'A snapshot for {period} already exists. Replace it with the current live values?',
              { period: periodLabel(current, locale) },
            )}
          </p>
        }
        confirmLabel={t('Replace')}
        cancelLabel={t('Cancel')}
        onConfirm={() => void capture()}
        onClose={() => setReplaceOpen(false)}
        busy={capturing}
        danger={false}
      />

      <ExportPdfDialog open={exportOpen} onClose={() => setExportOpen(false)} />
      <CaptureSnapshotDialog
        assets={assets}
        liabilities={liabilities}
        snapshots={snapshots}
        open={dateCaptureOpen}
        onClose={() => setDateCaptureOpen(false)}
        onCaptured={(date) => {
          setDateCaptureOpen(false)
          setSelectedPeriod(date)
        }}
      />
    </>
  )
}
