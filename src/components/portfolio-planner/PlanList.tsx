import { useState } from 'react'
import { formatMoney, formatPercent } from '../../domain/money'
import { formatDate } from '../../domain/periods'
import { requiredReturn } from '../../domain/portfolioPlanning'
import type { PortfolioBaseline, PortfolioPlan, PortfolioScenario } from '../../domain/types'
import { useI18n } from '../../i18n'
import { Badge, Button, Card, ConfirmDialog, EmptyState } from '../ui'

export function PlanList({
  plans,
  baselines,
  scenarios,
  onCreate,
  onOpen,
  onDuplicate,
  onArchive,
  onDelete,
}: {
  plans: PortfolioPlan[]
  baselines: PortfolioBaseline[]
  scenarios: PortfolioScenario[]
  onCreate: () => void
  onOpen: (id: string) => void
  onDuplicate: (id: string) => void
  onArchive: (id: string, archived: boolean) => void
  onDelete: (id: string) => void
}) {
  const { t, locale } = useI18n()
  const [pendingDelete, setPendingDelete] = useState<PortfolioPlan | null>(null)

  if (plans.length === 0) {
    return (
      <Card>
        <EmptyState
          icon="chart"
          title={t('No portfolio plans yet')}
          body={t(
            'Create a plan to test whether your current assets can reach a target net worth.',
          )}
          action={
            <Button icon="plus" onClick={onCreate}>
              {t('Create plan')}
            </Button>
          }
        />
      </Card>
    )
  }

  return (
    <>
      <div className="planner-plan-grid">
        {[...plans]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((plan) => {
            const baseline = baselines.find((entry) => entry.id === plan.baselineId)
            const planScenarios = scenarios.filter((entry) => entry.planId === plan.id)
            const activeScenario = planScenarios.find(
              (entry) => entry.id === plan.activeScenarioId,
            )
            const required = baseline ? requiredReturn(baseline, plan.objective) : null
            return (
              <Card
                key={plan.id}
                className="planner-plan-card"
                title={
                  <span className="planner-plan-title">
                    {plan.name}
                    {plan.status === 'archived' ? (
                      <Badge tone="neutral">{t('Archived')}</Badge>
                    ) : null}
                  </span>
                }
                subtitle={plan.description}
                actions={
                  <Button size="sm" variant="soft" onClick={() => onOpen(plan.id)}>
                    {t('Open plan')}
                  </Button>
                }
              >
                <dl className="planner-facts">
                  <div>
                    <dt>{t('Baseline')}</dt>
                    <dd className="num">
                      {baseline ? formatDate(baseline.capturedAt.slice(0, 10), locale) : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('Current net worth')}</dt>
                    <dd className="num">{formatMoney(baseline?.totals.totalNav ?? 0, locale)}</dd>
                  </div>
                  <div>
                    <dt>{t('Target NAV')}</dt>
                    <dd className="num">{formatMoney(plan.objective.targetNav, locale)}</dd>
                  </div>
                  <div>
                    <dt>{t('Target date')}</dt>
                    <dd className="num">{formatDate(plan.objective.targetDate, locale)}</dd>
                  </div>
                  <div>
                    <dt>{t('Required return')}</dt>
                    <dd className="num">
                      {required?.requiredAnnualReturn === null ||
                      required?.requiredAnnualReturn === undefined
                        ? '—'
                        : formatPercent(required.requiredAnnualReturn, locale)}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('Active scenario')}</dt>
                    <dd>{activeScenario?.name ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>{t('Created')}</dt>
                    <dd className="num">{formatDate(plan.createdAt.slice(0, 10), locale)}</dd>
                  </div>
                  <div>
                    <dt>{t('Last updated')}</dt>
                    <dd className="num">{formatDate(plan.updatedAt.slice(0, 10), locale)}</dd>
                  </div>
                </dl>
                <div className="planner-card-actions">
                  <Button size="sm" variant="soft" onClick={() => onDuplicate(plan.id)}>
                    {t('Duplicate')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onArchive(plan.id, plan.status !== 'archived')}
                  >
                    {plan.status === 'archived' ? t('Restore') : t('Archive')}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => setPendingDelete(plan)}>
                    {t('Delete')}
                  </Button>
                </div>
              </Card>
            )
          })}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={t('Delete plan?')}
        body={
          <p>
            {t(
              'This deletes only the planner records for this plan. Your assets, liabilities and activities are not changed.',
            )}
          </p>
        }
        confirmLabel={t('Delete plan')}
        cancelLabel={t('Cancel')}
        danger
        onClose={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) onDelete(pendingDelete.id)
          setPendingDelete(null)
        }}
      />
    </>
  )
}
