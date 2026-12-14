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

const EPSILON = 1e-9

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
  const [blockedGroup, setBlockedGroup] = useState<PlannerGroup | null>(null)
  const check = fullAllocation(allocation)
  const total = PLANNER_GROUPS.reduce((sum, group) => sum + allocation[group], 0)
  const unallocated = Math.max(0, 1 - total)
  const atFull = check.ok && unallocated <= EPSILON

  const labelOf = (group: PlannerGroup) =>
    group === 'other' ? t('Other (incl. bonds)') : t(GROUP_META[group].label)

  const helpIdOf = (group: PlannerGroup) => `planner-help-${group}`

  /**
   * Each slider keeps its own fixed 0-100 track so moving one group never
   * shifts the thumbs of the other groups. The sum is capped instead: a drag
   * past the remaining headroom snaps back to the current value and reports
   * that 100% has been reached.
   */
  const handleShareInput = (group: PlannerGroup, input: HTMLInputElement) => {
    const requested = Number(input.value) / 100
    if (!Number.isFinite(requested)) return

    const current = allocation[group]
    const ceiling = maxShare(allocation, group)
    // Only growth is capped; a slider must always be able to move down.
    const blocked = requested > current + EPSILON && requested > ceiling + EPSILON

    if (!blocked) {
      if (blockedGroup !== null) setBlockedGroup(null)
      if (Math.abs(requested - current) > EPSILON) onChange(group, requested)
      return
    }

    // Never shrink a share while blocking; only fill the remaining headroom.
    const next = Math.max(current, Math.floor(ceiling * 100) / 100)
    input.value = String(Math.round(next * 100))
    setBlockedGroup(group)
    if (Math.abs(next - current) > EPSILON) onChange(group, next)
  }

  return (
    <div className="planner-sliders">
      {PLANNER_GROUPS.map((group) => {
        const share = allocation[group]
        const label = labelOf(group)
        const percent = Math.min(100, Math.round(share * 100))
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
                  max={100}
                  step={1}
                  value={percent}
                  aria-label={t('Allocation for {group}', { group: label })}
                  onInput={(event) => handleShareInput(group, event.currentTarget)}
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

      <div role="status" aria-live="polite">
        {!check.ok ? (
          <InlineNotice tone="danger">
            {t('Total allocation is {value}, above 100%. Reduce at least one slider.', {
              value: formatPercent(total, locale),
            })}
          </InlineNotice>
        ) : blockedGroup !== null && atFull ? (
          <InlineNotice tone="warning">
            {t('Allocation reached 100%. Lower another group before raising {group}.', {
              group: labelOf(blockedGroup),
            })}
          </InlineNotice>
        ) : atFull ? (
          <InlineNotice tone="success">{t('Allocation reached 100%.')}</InlineNotice>
        ) : (
          <InlineNotice tone="info">
            {t('{value} is not allocated yet and is treated as cash.', {
              value: formatPercent(unallocated, locale),
            })}
          </InlineNotice>
        )}
      </div>

      <div className="planner-slider-actions">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setBlockedGroup(null)
            onReset()
          }}
        >
          {t('Reset to ledger')}
        </Button>
      </div>
    </div>
  )
}
