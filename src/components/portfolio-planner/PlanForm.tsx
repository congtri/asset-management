import { useEffect, useState } from 'react'
import { parseMoneyInput } from '../../domain/money'
import { todayIso } from '../../domain/periods'
import { useI18n } from '../../i18n'
import type { PlanningRiskProfileName } from '../../domain/types'
import { portfolioTemplate } from '../../domain/portfolioTemplates'
import { Button, Field, Modal, Segmented } from '../ui'
import { TemplatePreview } from './TemplatePreview'

export interface PlanFormValues {
  name: string
  description: string
  targetNav: number
  targetDate: string
  monthlyContribution: number
  templateId: PlanningRiskProfileName | null
}

export function PlanForm({
  open,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean
  busy?: boolean
  onClose: () => void
  onSubmit: (values: PlanFormValues) => void
}) {
  const { t } = useI18n()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [targetNav, setTargetNav] = useState('')
  const [targetDate, setTargetDate] = useState('')
  const [monthlyContribution, setMonthlyContribution] = useState('')
  const [startMode, setStartMode] = useState<'template' | 'manual'>('template')
  const [riskAppetite, setRiskAppetite] = useState<PlanningRiskProfileName>('moderate')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setName('')
    setDescription('')
    setTargetNav('')
    const nextYear = new Date()
    nextYear.setFullYear(nextYear.getFullYear() + 10)
    setTargetDate(todayIso(nextYear))
    setMonthlyContribution('')
    setStartMode('template')
    setRiskAppetite('moderate')
    setError(null)
  }, [open])

  const submit = () => {
    const target = parseMoneyInput(targetNav) ?? 0
    const contribution = parseMoneyInput(monthlyContribution) ?? 0
    if (!name.trim()) {
      setError(t('Enter a plan name.'))
      return
    }
    if (target <= 0) {
      setError(t('Enter a target net worth greater than zero.'))
      return
    }
    if (!targetDate || targetDate <= todayIso()) {
      setError(t('Set a target date after today.'))
      return
    }
    setError(null)
    onSubmit({
      name: name.trim(),
      description: description.trim(),
      targetNav: target,
      targetDate,
      monthlyContribution: contribution,
      templateId: startMode === 'template' ? riskAppetite : null,
    })
  }

  return (
    <Modal
      open={open}
      title={t('New portfolio plan')}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button onClick={submit} loading={busy}>
            {t('Create plan')}
          </Button>
        </>
      }
    >
      <div className="planner-form">
        <Field label={t('Plan name')} htmlFor="plan-name" error={error ?? undefined}>
          <input
            id="plan-name"
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('Retirement, house, financial independence')}
          />
        </Field>
        <Field label={t('Description')} htmlFor="plan-description" hint={t('Optional')}>
          <textarea
            id="plan-description"
            className="input"
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <Field label={t('Target net worth')} htmlFor="plan-target-nav" hint={t('Total assets minus liabilities, in VND')}>
          <input
            id="plan-target-nav"
            className="input num"
            inputMode="numeric"
            value={targetNav}
            onChange={(event) => setTargetNav(event.target.value)}
          />
        </Field>
        <Field label={t('Target date')} htmlFor="plan-target-date">
          <input
            id="plan-target-date"
            className="input"
            type="date"
            value={targetDate}
            onChange={(event) => setTargetDate(event.target.value)}
          />
        </Field>
        <Field
          label={t('Monthly contribution')}
          htmlFor="plan-contribution"
          hint={t('New external money added each month. Internal transfers do not count.')}
        >
          <input
            id="plan-contribution"
            className="input num"
            inputMode="numeric"
            value={monthlyContribution}
            onChange={(event) => setMonthlyContribution(event.target.value)}
          />
        </Field>
        <Field label={t('Start with')} htmlFor="plan-start-mode">
          <Segmented
            ariaLabel={t('Start with')}
            fullWidth
            value={startMode}
            options={[
              { value: 'template', label: t('Suggested package') },
              { value: 'manual', label: t('Manual setup') },
            ]}
            onChange={setStartMode}
          />
        </Field>

        {startMode === 'template' ? (
          <>
            <Field label={t('Risk appetite')} htmlFor="plan-risk-appetite">
              <Segmented
                ariaLabel={t('Risk appetite')}
                fullWidth
                value={riskAppetite}
                options={[
                  { value: 'conservative', label: t('Conservative') },
                  { value: 'moderate', label: t('Moderate') },
                  { value: 'aggressive', label: t('Aggressive') },
                ]}
                onChange={setRiskAppetite}
              />
            </Field>
            <TemplatePreview template={portfolioTemplate(riskAppetite)} />
          </>
        ) : (
          <p className="muted small">
            {t(
              'Manual setup starts with blank assumptions. You can enter returns, volatility, correlations and weights yourself.',
            )}
          </p>
        )}

        <p className="muted small">
          {t(
            'The plan captures a copy of your active assets and liabilities now. Your actual Asset Ledger records are never changed.',
          )}
        </p>
      </div>
    </Modal>
  )
}
