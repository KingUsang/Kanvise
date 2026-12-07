import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { AUDIENCE_LABELS, type HelpGuide } from '@/content/help'
import { guideIcons, guideTints } from './guide-icons'

export function GuideCard({
  guide,
  snippet,
  referrer,
}: {
  guide: HelpGuide
  snippet?: string
  referrer?: string
}) {
  const Icon = guideIcons[guide.icon]
  const href = referrer ? `/help/${guide.slug}?from=${encodeURIComponent(referrer)}` : `/help/${guide.slug}`
  return (
    <Link
      href={href}
      className="group flex h-full gap-4 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-5 shadow-dashboard-card transition hover:-translate-y-0.5 hover:border-dashboard-primary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus motion-reduce:transform-none motion-reduce:transition-none"
    >
      <span
        aria-hidden="true"
        className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${guideTints[guide.audience]}`}
      >
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-dashboard-muted">{AUDIENCE_LABELS[guide.audience]}</span>
          <span aria-hidden="true" className="text-xs text-dashboard-outline-strong">·</span>
          <span className="text-xs text-dashboard-muted">{guide.minutes} min read</span>
        </span>
        <span className="mt-1 block text-base font-medium leading-6 text-dashboard-foreground group-hover:text-dashboard-primary">
          {guide.title}
        </span>
        <span className="mt-1.5 line-clamp-2 block text-dashboard-small leading-5 text-dashboard-muted">
          {snippet ?? guide.summary}
        </span>
        <span className="mt-3 inline-flex items-center gap-1.5 text-dashboard-small font-medium text-dashboard-primary">
          Read guide
          <ArrowRight aria-hidden="true" className="size-4 transition group-hover:translate-x-1 motion-reduce:transition-none" />
        </span>
      </span>
    </Link>
  )
}
