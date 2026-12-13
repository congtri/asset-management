import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { db } from '../db/db'
import { SimulationDashboard } from '../components/portfolio-planner/SimulationDashboard'
import { SimulationExplanation } from '../components/portfolio-planner/SimulationExplanation'
import { Button, Card, PageHeader } from '../components/ui'
import { useI18n } from '../i18n'

export function PortfolioSimulationPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const plans = useLiveQuery(() => db.portfolioPlans.toArray(), [], [])
  const baselines = useLiveQuery(() => db.portfolioBaselines.toArray(), [], [])
  const scenarios = useLiveQuery(() => db.portfolioScenarios.toArray(), [], [])

  const planId = searchParams.get('plan')
  const plan = plans.find((entry) => entry.id === planId)
  const planScenarios = plan
    ? scenarios.filter((entry) => entry.planId === plan.id)
    : []
  const activeScenario =
    planScenarios.find((entry) => entry.id === plan?.activeScenarioId) ??
    planScenarios[0]
  const baseline = activeScenario
    ? baselines.find((entry) => entry.id === activeScenario.baselineId)
    : plan
      ? baselines.find((entry) => entry.id === plan.baselineId)
      : undefined

  const backToPlan = () => {
    navigate(
      planId
        ? `/tools/portfolio-planner?plan=${planId}`
        : '/tools/portfolio-planner',
    )
  }

  return (
    <>
      <PageHeader
        title={t('Simulation results')}
        subtitle={plan?.name}
        actions={
          <Button variant="ghost" onClick={backToPlan}>
            {t('Back to plan')}
          </Button>
        }
      />

      {!plan ? (
        <Card>
          <p className="muted">{t('This plan no longer exists.')}</p>
          <Button onClick={backToPlan}>{t('Back to plans')}</Button>
        </Card>
      ) : !activeScenario || !baseline ? (
        <Card>
          <p className="muted">
            {t('This plan needs a saved baseline and scenario before it can be simulated.')}
          </p>
          <Button onClick={backToPlan}>{t('Back to plan')}</Button>
        </Card>
      ) : (
        <div className="planner-stack">
          <SimulationDashboard plan={plan} baseline={baseline} scenario={activeScenario} />
          <SimulationExplanation
            plan={plan}
            baseline={baseline}
            scenario={activeScenario}
          />
        </div>
      )}
    </>
  )
}
