import type { HelpVisual } from '@/content/help'

function Pin({ n }: { n: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-dashboard-primary text-xs font-medium text-white shadow-sm ring-2 ring-white"
    >
      {n}
    </span>
  )
}

export function HelpVisualFigure({ visual }: { visual: HelpVisual }) {
  const isMobile = visual.frame === 'mobile'
  const callouts = visual.callouts ?? []
  const pinnedCallouts = callouts.filter((item) => typeof item.x === 'number' && typeof item.y === 'number')

  return (
    <figure className="mt-5 rounded-xl border border-dashboard-outline bg-dashboard-page p-3.5 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-0.5">
        <span className="text-xs font-medium uppercase tracking-[0.12em] text-dashboard-muted">
          In Kanvise
        </span>
        <span className="text-xs text-dashboard-muted">{visual.title}</span>
      </div>

      <div
        className={
          isMobile
            ? 'flex justify-center rounded-xl border border-dashboard-outline bg-dashboard-surface-subtle/70 px-4 py-5'
            : 'overflow-hidden rounded-xl border border-dashboard-outline bg-dashboard-surface shadow-sm'
        }
      >
        <div
          className={
            isMobile
              ? 'relative w-full max-w-[300px] overflow-hidden rounded-[22px] border border-dashboard-outline-strong bg-dashboard-surface shadow-md'
              : 'relative w-full'
          }
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- static local product screenshot with explicit dimensions */}
          <img
            src={visual.src}
            alt={visual.alt}
            width={visual.width}
            height={visual.height}
            loading="lazy"
            decoding="async"
            className="block h-auto w-full select-none"
          />
          {pinnedCallouts.map((callout) => (
            <span
              key={callout.number}
              aria-hidden="true"
              style={{ left: `${callout.x}%`, top: `${callout.y}%` }}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
            >
              <Pin n={callout.number} />
            </span>
          ))}
        </div>
      </div>

      {callouts.length > 0 ? (
        <ol
          className={`mt-4 grid gap-3 ${
            callouts.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
          }`}
        >
          {callouts.map((callout) => (
            <li
              key={callout.number}
              className="flex items-start gap-2.5 rounded-lg border border-dashboard-outline bg-dashboard-surface p-3 text-xs leading-5 text-dashboard-muted"
            >
              <Pin n={callout.number} />
              <span className="min-w-0">
                <strong className="block font-medium text-dashboard-foreground">
                  {callout.label}
                </strong>
                {callout.detail}
              </span>
            </li>
          ))}
        </ol>
      ) : null}

      <figcaption className="mt-3 px-0.5 text-xs leading-5 text-dashboard-muted">
        {visual.caption}
      </figcaption>
    </figure>
  )
}
