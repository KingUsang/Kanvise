/**
 * Thin progress bar for counts that are already written out beside it
 * ("4 of 7 handed in"), so it is decorative: the text carries the meaning.
 */
export function Meter({ value, max, tone = 'primary', className = '' }: {
  value: number
  max: number
  tone?: 'primary' | 'success' | 'warning' | 'muted'
  className?: string
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  const fill = {
    primary: 'bg-dashboard-primary',
    success: 'bg-dashboard-success',
    warning: 'bg-dashboard-warning',
    muted: 'bg-dashboard-muted',
  }[tone]
  return (
    <span aria-hidden="true" className={`block h-1.5 w-full overflow-hidden rounded-full bg-dashboard-surface-hover ${className}`.trim()}>
      <span className={`block h-full rounded-full ${fill}`} style={{ width: `${pct}%` }} />
    </span>
  )
}
