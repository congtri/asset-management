import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { AllocationChart } from '../components/charts'
import { BalanceSheet } from '../components/BalanceSheet'
import { CaptureSnapshotDialog } from '../components/CaptureSnapshotDialog'
import { Money } from '../components/Money'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LinkButton,
  PageHeader,
} from '../components/ui'
import { db } from '../db/db'
import { formatPercent } from '../domain/money'
import {
  ACTIVITY_META,
  balanceSheetOf,
  allocationOf,
  changeBetween,
  flowsBetween,
  latestSnapshotAtOrBefore,
  previousSnapshot,
  snapshotTotal,
} from '../domain/netWorth'
import {
  currentPeriod,
  formatDate,
  formatDateTime,
  periodEnd,
  periodLabel,
  periodStart,
  snapshotLabel,
  todayIso,
} from '../domain/periods'
import { ASSET_GROUPS, GROUP_META } from '../domain/types'
import { useI18n } from '../i18n'
import { useApp } from '../store/app'

export function OverviewPage() {
  const { t, locale } = useI18n()
  const {
    settings,
    overviewValuesHidden: hideValues,
    setOverviewValuesHidden: setHideValues,
  } = useApp()
  const assets = useLiveQuery(() => db.assets.toArray(), [], [])
  const liabilities = useLiveQuery(() => db.liabilities.toArray(), [], [])
  const activities = useLiveQuery(() => db.activities.toArray(), [], [])
  const snapshots = useLiveQuery(() => db.snapshots.toArray(), [], [])
  const [dateCaptureOpen, setDateCaptureOpen] = useState(false)

  const balanceSheet = balanceSheetOf(assets, liabilities)
  const totals = balanceSheet.assets
  const allocation = allocationOf(totals)
  const activeAssets = assets.filter((asset) => !asset.archived)
  const period = currentPeriod()
  const today = todayIso()
  const currentSnapshot = snapshots.find((snapshot) => snapshot.period === today)
  const baseline = currentSnapshot
    ? previousSnapshot(snapshots, today)
    : latestSnapshotAtOrBefore(snapshots, today)
  const change = baseline
    ? changeBetween(snapshotTotal(baseline), balanceSheet.netWorth)
    : null

  const quarterStart = periodStart(period)
  const quarterEnd = periodEnd(period)
  const flows = flowsBetween(activities, quarterStart, quarterEnd)
  const savings = flows.income - flows.expenses - flows.interestPaid
  const hasQuarterActivity = activities.some(
    (activity) => activity.date >= quarterStart && activity.date <= quarterEnd,
  )

  const recent = [...activities]
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    )
    .slice(0, 5)

  return (
    <>
      <PageHeader
        title={t('Overview')}
        subtitle={formatDate(todayIso(), locale)}
        actions={
          <>
            <LinkButton to="/assets" variant="soft" icon="plus">
              {t('Add asset')}
            </LinkButton>
            <Button
              icon={currentSnapshot ? 'refresh' : 'check'}
              onClick={() => setDateCaptureOpen(true)}
            >
              {t(currentSnapshot ? 'Update snapshot' : 'Capture by date')}
            </Button>
          </>
        }
      />

      <section className="hero card">
        <div className="hero-top">
          <div className="hero-value-wrap">
            <div className="hero-eyebrow">
              <p className="eyebrow">{t('Net worth')}</p>
              <Button
                variant="ghost"
                size="sm"
                className="overview-privacy-toggle"
                icon={hideValues ? 'eyeOff' : 'eye'}
                aria-label={t(hideValues ? 'Show amounts' : 'Hide amounts')}
                aria-pressed={hideValues}
                title={t(hideValues ? 'Show amounts' : 'Hide amounts')}
                onClick={() => setHideValues((hidden) => !hidden)}
              />
            </div>
            <Money value={balanceSheet.netWorth} className="hero-value" masked={hideValues} />
            {change ? (
              <div
                className={`delta ${
                  hideValues ? '' : change.amount >= 0 ? 'is-up' : 'is-down'
                }`}
              >
                <span className="delta-amount">
                  {!hideValues && (change.amount >= 0 ? '+' : '−')}
                  <Money
                    value={Math.abs(change.amount)}
                    masked={hideValues}
                  />
                  {!hideValues && change.fraction !== null && (
                    <span className="delta-percent">
                      ({formatPercent(Math.abs(change.fraction), locale)})
                    </span>
                  )}
                </span>
                <span className="delta-label">
                  {t('since {period}', { period: snapshotLabel(baseline!.period, locale) })}
                </span>
              </div>
            ) : (
              <p className="muted">{t('No snapshot yet. Capture one to start the trend.')}</p>
            )}
          </div>
          <div className="hero-side">
            <span className="hero-period">{formatDate(today, locale)}</span>
            {currentSnapshot ? (
              <>
                <Badge tone="accent">{t('Captured')}</Badge>
                <p className="muted small">
                  {t('Snapshot for {date} is up to date.', { date: formatDate(today, locale) })}
                </p>
              </>
            ) : (
              <>
                <Badge tone="gold">{t('Not captured')}</Badge>
                <p className="muted small">
                  {t('Capture a dated snapshot to track changes over time.')}
                </p>
              </>
            )}
          </div>
        </div>
        <div className="hero-foot">
          <div className="hero-stat">
            <span>{t('Assets tracked')}</span>
            <strong
              className="num"
              aria-label={hideValues ? t('Count hidden') : undefined}
            >
              {hideValues ? '***' : activeAssets.length}
            </strong>
          </div>
          <div className="hero-stat">
            <span>{t('Groups with value')}</span>
            <strong className="num">{allocation.filter((slice) => slice.value > 0).length}</strong>
          </div>
          <div className="hero-stat">
            <span>{t('Last backup')}</span>
            <strong className="num">
              {settings?.lastBackupAt
                ? formatDateTime(settings.lastBackupAt, locale)
                : t('Never')}
            </strong>
          </div>
        </div>
      </section>

      {activeAssets.length === 0 ? (
        <Card>
          <EmptyState
            icon="wallet"
            title={t('Add your first asset')}
            body={t(
              'Cash, savings, stocks, gold and property in one place. Everything stays on this device.',
            )}
            action={
              <LinkButton to="/assets" icon="plus">
                {t('Add asset')}
              </LinkButton>
            }
          />
        </Card>
      ) : (
        <>
          <div className="two-col">
            <Card
              title={t('Allocation')}
              subtitle={t('Share of total assets by group')}
              actions={
                <Link className="text-link" to="/assets">
                  {t('Manage assets')}
                </Link>
              }
            >
              <AllocationChart
                slices={allocation}
                total={totals.total}
                hideValues={hideValues}
              />
            </Card>

            <Card title={t('By group')} subtitle={t('Current values')}>
              <div className="group-grid">
                {ASSET_GROUPS.map((group) => {
                  const value = totals.groups[group]
                  const share = totals.total > 0 ? value / totals.total : 0
                  return (
                    <div className="group-tile" key={group}>
                      <span
                        className="legend-dot"
                        style={{ background: GROUP_META[group].color }}
                        aria-hidden="true"
                      />
                      <span className="group-label">{t(GROUP_META[group].label)}</span>
                      <Money
                        value={value}
                        className="group-value"
                        compact
                        masked={hideValues}
                      />
                      <span className="group-share num">{formatPercent(share, locale)}</span>
                    </div>
                  )
                })}
              </div>
            </Card>
          </div>

          <div className="two-col">
            <Card
              title={t('Recent activity')}
              actions={
                <Link className="text-link" to="/activity">
                  {t('View all')}
                </Link>
              }
            >
              {recent.length === 0 ? (
                <p className="muted">{t('No activity recorded yet.')}</p>
              ) : (
                <ul className="mini-list">
                  {recent.map((activity) => {
                    const meta = ACTIVITY_META[activity.type]
                    return (
                      <li key={activity.id} className="mini-row">
                        <span className={`activity-dot type-${activity.type}`} aria-hidden="true" />
                        <div className="mini-main">
                          <span>{t(meta.label)}</span>
                          <small>
                            {formatDate(activity.date, locale)}
                            {activity.note ? ` · ${activity.note}` : ''}
                          </small>
                        </div>
                        <Money
                          className={meta.sign < 0 ? 'neg' : meta.sign > 0 ? 'pos' : ''}
                          value={activity.amount * meta.sign}
                          signed={meta.sign !== 0}
                          masked={hideValues}
                        />
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>

            <Card title={t('This quarter')} subtitle={periodLabel(period, locale)}>
              {hasQuarterActivity ? (
                <dl className="flow-list">
                  <div>
                    <dt>{t('Income')}</dt>
                    <dd>
                      <Money value={flows.income} signed masked={hideValues} />
                    </dd>
                  </div>
                  <div>
                    <dt>{t('Expenses')}</dt>
                    <dd>
                      <Money value={-flows.expenses} masked={hideValues} />
                    </dd>
                  </div>
                  <div>
                    <dt>{t('Interest paid')}</dt>
                    <dd>
                      <Money value={-flows.interestPaid} masked={hideValues} />
                    </dd>
                  </div>
                  <div className="flow-subtotal">
                    <dt>{t('Savings')}</dt>
                    <dd>
                      <Money value={savings} signed masked={hideValues} />
                    </dd>
                  </div>
                  <div>
                    <dt>{t('Dividends and interest')}</dt>
                    <dd>
                      <Money value={flows.passiveIncome} signed masked={hideValues} />
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="muted">{t('Nothing recorded this quarter yet.')}</p>
              )}
            </Card>
          </div>
        </>
      )}

      <BalanceSheet
        assets={activeAssets}
        liabilities={liabilities}
        totalAssets={totals.total}
        totalLiabilities={balanceSheet.liabilities}
        netWorth={balanceSheet.netWorth}
        hideValues={hideValues}
      />

      {activeAssets.length > 0 && !settings?.lastBackupAt ? (
        <Card className="reminder">
          <div className="reminder-row">
            <div>
              <strong>{t('No backup yet')}</strong>
              <p className="muted">
                {t('Back up your data so a lost device does not mean lost records.')}
              </p>
            </div>
            <LinkButton to="/settings" variant="soft" icon="download">
              {t('Set up backups')}
            </LinkButton>
          </div>
        </Card>
      ) : null}

      <CaptureSnapshotDialog
        assets={assets}
        liabilities={liabilities}
        snapshots={snapshots}
        open={dateCaptureOpen}
        onClose={() => setDateCaptureOpen(false)}
        onCaptured={() => setDateCaptureOpen(false)}
      />
    </>
  )
}
