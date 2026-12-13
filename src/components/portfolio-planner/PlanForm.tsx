import { useEffect, useState } from 'react'
import { parseMoneyInput } from '../../domain/money'
import { todayIso } from '../../domain/periods'
import { useI18n } from '../../i18n'
import { Button, Field, Modal } from '../ui'

export interface PlanFormValues {
  name: string
  description: string
  targetNav: number
  targetDate: string
  monthlyContribution: number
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
    })
  }

  return (
    <Modal
      open={open}
      title={t('New portfolio plan')}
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
        <p className="muted small">
          {t(
            'The plan captures a copy of your active assets and liabilities now. Your actual Asset Ledger records are never changed.',
          )}
        </p>
      </div>
    </Modal>
  )
}
