export function HelpButton({
  label,
  expanded,
  controls,
  onClick,
}: {
  label: string
  expanded: boolean
  controls: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className="planner-help-btn"
      aria-label={label}
      aria-expanded={expanded}
      aria-controls={expanded ? controls : undefined}
      onClick={onClick}
    >
      <span aria-hidden="true">?</span>
    </button>
  )
}
