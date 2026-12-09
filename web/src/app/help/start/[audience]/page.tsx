import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { ClassroomLink } from '@/components/classroom/classroom-link'
import { guideIcons, guideTints } from '@/components/help/guide-icons'
import { findGettingStartedPath, gettingStartedPaths } from '@/content/help'

type Props = { params: Promise<{ audience: string }> }

export function generateStaticParams() {
  return gettingStartedPaths.map((path) => ({ audience: path.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const path = findGettingStartedPath((await params).audience)
  return path
    ? {
        title: `${path.title} | Kanvise Help`,
        description: path.summary,
        alternates: { canonical: `/help/start/${path.slug}` },
      }
    : {}
}

export default async function GettingStartedPathPage({ params }: Props) {
  const path = findGettingStartedPath((await params).audience)
  if (!path) notFound()
  const Icon = guideIcons[path.icon]

  return (
    <div className="mx-auto max-w-3xl px-5 py-8 sm:py-10">
      <Link
        href="/help"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        All guides
      </Link>

      <header className="mt-4">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className={`flex size-12 items-center justify-center rounded-2xl ${guideTints[path.audience]}`}
          >
            <Icon className="size-6" />
          </span>
          <span className="rounded-full bg-dashboard-surface-subtle px-3 py-1 text-xs font-medium text-dashboard-muted">
            {path.badge} · Getting started
          </span>
        </div>
        <h1 className="mt-4 text-dashboard-page-title font-medium tracking-tight text-dashboard-foreground sm:text-dashboard-page-title-desktop">
          {path.title}
        </h1>
        <p className="mt-3 text-base leading-7 text-dashboard-muted">{path.intro}</p>
      </header>

      <ol className="mt-8 space-y-4">
        {path.steps.map((step, index) => {
          const AppActionLink = step.appAction?.href.startsWith('/class/') ? ClassroomLink : Link
          return (
            <li
              key={step.title}
              className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-5 shadow-dashboard-card"
            >
              <div className="flex items-start gap-3.5">
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-dashboard-primary text-sm font-medium text-white"
                >
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-medium text-dashboard-foreground">{step.title}</h2>
                  <p className="mt-1 text-dashboard-small leading-6 text-dashboard-muted">{step.why}</p>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <Link
                      href={`/help/${step.guideSlug}?from=path:${path.slug}`}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-dashboard-control border border-dashboard-outline-strong bg-dashboard-surface px-4 text-sm font-medium text-dashboard-foreground hover:bg-dashboard-surface-hover"
                    >
                      Read guide
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                    {step.appAction ? (
                      <AppActionLink
                        href={step.appAction.href}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-dashboard-control bg-dashboard-primary px-4 text-sm font-medium text-white hover:bg-[#241f60]"
                      >
                        {step.appAction.label}
                        <ArrowRight aria-hidden="true" className="size-4" />
                      </AppActionLink>
                    ) : null}
                  </div>
                </div>
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
