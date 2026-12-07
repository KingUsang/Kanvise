/** How far through the getting-started steps, as a ring with the count inside. */
export function ProgressRing({ completed, total, size = 56 }: { completed: number; total: number; size?: number }) {
  const stroke = size > 40 ? 5 : 3.5
  const radius = (size - stroke) / 2
  const length = 2 * Math.PI * radius
  return (
    <span aria-hidden="true" className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} className="stroke-dashboard-outline" />
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} strokeLinecap="round" className="stroke-dashboard-location transition-[stroke-dashoffset] duration-700 motion-reduce:transition-none" strokeDasharray={length} strokeDashoffset={length * (1 - (total ? completed / total : 0))} />
      </svg>
      {size > 40 ? <span className="absolute text-dashboard-small font-medium text-dashboard-foreground">{completed}/{total}</span> : null}
    </span>
  )
}
