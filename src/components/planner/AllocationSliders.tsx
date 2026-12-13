import { Button, InlineNotice } from '../ui'
import { GROUP_META, type PlannerAllocation, type PlannerAllocationGroup } from '../../domain/types'
import { otherShare, PLANNER_ALLOCATION_GROUPS } from '../../domain/planner'
import { formatMoney, formatPercent } from '../../domain/money'
import { useI18n } from '../../i18n'

export function AllocationSliders({
  allocation,
  currentNav,
  exceeds,
  onChange,
  onReset,
}: {
  allocation: PlannerAllocation
  currentNav: number
  exceeds: boolean
  onChange: (group: PlannerAllocationGroup, share: number) => void
  onReset: () => void
}) {
  const { t, locale } = useI18n()
  const other = otherShare(allocation)

  const labelOf = (group: PlannerAllocationGroup) => t(GROUP_META[group].label)

  return (
    <div className="planner-sliders">
      {PLANNER_ALLOCATION_GROUPS.map((group) => {
        const share = allocation[group]
        const label = labelOf(group)
        return (
          <div className="planner-slider-row" key={group}>
            <div className="planner-slider-head">
              <label htmlFor={`planner-share-${group}`}>{label}</label>
              <b className="num">
                {formatPercent(share, locale)}
                <span className="planner-slider-amount">
                  {formatMoney(share * currentNav, locale)}
                </span>
              </b>
            </div>
            <input
              id={`planner-share-${group}`}
              className="tool-range"
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(share * 100)}
              aria-label={t('Allocation for {group}', { group: label })}
              onChange={(event) => onChange(group, Number(event.target.value) / 100)}
            />
          </div>
        )
      })}

      <div className="planner-slider-row is-auto">
        <div className="planner-slider-head">
          <span>{t('Other (incl. bonds)')}</span>
          <b className="num">
            {formatPercent(other, locale)}
            <span className="planner-slider-amount">
              {formatMoney(other * currentNav, locale)}
            </span>
          </b>
        </div>
        <p className="tool-note">
          {t(
            'Includes bonds, funds, and other assets. Default expected return follows government bonds.',
          )}
        </p>
      </div>

      {exceeds ? (
        <InlineNotice tone="danger">{t('Total allocation exceeds 100%.')}</InlineNotice>
      ) : null}

      <div className="planner-slider-actions">
        <Button variant="ghost" size="sm" onClick={onReset}>
          {t('Reset to ledger')}
        </Button>
      </div>
    </div>
  )
}
