import { useState } from 'react'
import { Button, InlineNotice } from '../ui'
import {
  GROUP_META,
  PLANNER_GROUPS,
  type PlannerAllocation,
  type PlannerGroup,
} from '../../domain/types'
import { fullAllocation, maxShare } from '../../domain/planner'
import { formatMoney, formatPercent } from '../../domain/money'
import { useI18n } from '../../i18n'
import { HelpButton } from './HelpButton'

const HELP_TEXT: Record<PlannerGroup, string> = {
  gold: 'Gold does not pay income and can swing with world prices.',
  cash: 'Cash and demand deposits earn almost nothing and lose purchasing power to inflation.',
  savings: 'Term deposits earn bank interest with low volatility.',
  stocks: 'Stocks and equity funds can grow faster but fall sharply in bad markets.',
  realEstate:
    'Real estate is slow to sell and this estimate excludes taxes and transaction costs.',
  other:
    'Includes bonds, funds, and other assets. Default expected return follows government bonds.',
}

export function AllocationSliders({
  allocation,
  returns,
  currentNav,
  onChange,
  onReturnChange,
  onReset,
}: {
  allocation: PlannerAllocation
  returns: Record<PlannerGroup, number>
  currentNav: number
  onChange: (group: PlannerGroup, share: number) => void
  onReturnChange: (group: PlannerGroup, value: number) => void
  onReset: () => void
}) {
  const { t, locale } = useI18n()
  const [openHelp, setOpenHelp] = useState<PlannerGroup | null>(null)
  const check = fullAllocation(allocation)
  const total = PLANNER_GROUPS.reduce((sum, group) => sum + allocation[group], 0)
  const unallocated = Math.max(0, 1 - total)

  const labelOf = (group: PlannerGroup) =>
    group === 'other' ? t('Other (incl. bonds)') : t(GROUP_META[group].label)

  const helpIdOf = (group: PlannerGroup) => `planner-help-${group}`

  return (
    <div className="planner-sliders">
      {PLANNER_GROUPS.map((group) => {
        const share = allocation[group]
        const label = labelOf(group)
        const maxPercent = Math.floor(maxShare(allocation, group) * 100 + 1e-9)
        const open = openHelp === group
        return (
          <div className="planner-slider-row" key={group}>
            <div className="planner-slider-head">
              <span className="planner-slider-label">
                <label htmlFor={`planner-share-${group}`}>{label}</label>
                <HelpButton
                  label={t('Explain {group}', { group: label })}
                  expanded={open}
                  controls={helpIdOf(group)}
                  onClick={() => setOpenHelp(open ? null : group)}
                />
              </span>
              <b className="num">
                {formatPercent(share, locale)}
                <span className="planner-slider-amount">
                  {formatMoney(share * currentNav, locale)}
                </span>
              </b>
            </div>
            {open ? (
              <p className="planner-help" id={helpIdOf(group)}>
                {t(HELP_TEXT[group])}
              </p>
            ) : null}
            <div className="planner-slider-controls">
              <div className="planner-slider-main">
                <span className="planner-slider-caption">{t('Allocation')}</span>
                <input
                  id={`planner-share-${group}`}
                  className="tool-range"
                  type="range"
                  min={0}
                  max={maxPercent}
                  step={1}
                  value={Math.min(maxPercent, Math.round(share * 100))}
                  aria-label={t('Allocation for {group}', { group: label })}
                  onInput={(event) => onChange(group, Number(event.currentTarget.value) / 100)}
                />
              </div>
              <div className="planner-slider-return">
                <span className="planner-slider-caption">
                  {t('Return')}
                  <b className="num">{formatPercent(returns[group], locale)}</b>
                </span>
                <input
                  id={`planner-return-${group}`}
                  className="tool-range"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.min(100, Math.round(returns[group] * 100))}
                  aria-label={t('Expected return for {group}', { group: label })}
                  onInput={(event) =>
                    onReturnChange(group, Number(event.currentTarget.value) / 100)
                  }
                />
              </div>
            </div>
          </div>
        )
      })}

      {!check.ok ? (
        <InlineNotice tone="danger">
          {t('Total allocation is {value}, above 100%. Reduce at least one slider.', {
            value: formatPercent(total, locale),
          })}
        </InlineNotice>
      ) : unallocated <= 1e-9 ? (
        <InlineNotice tone="success">{t('Allocation reached 100%.')}</InlineNotice>
      ) : (
        <InlineNotice tone="info">
          {t('{value} is not allocated yet and is treated as cash.', {
            value: formatPercent(unallocated, locale),
          })}
        </InlineNotice>
      )}

      <div className="planner-slider-actions">
        <Button variant="ghost" size="sm" onClick={onReset}>
          {t('Reset to ledger')}
        </Button>
      </div>
    </div>
  )
}
