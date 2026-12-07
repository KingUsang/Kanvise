'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Compass, LifeBuoy, Search, Wrench } from 'lucide-react'
import {
  gettingStartedPaths,
  helpArticles,
  helpCollections,
  sanitizeHelpQuery,
  searchArticles,
  SUPPORT_EMAIL,
  type HelpAudience,
} from '@/content/help'
import { track } from '@/lib/analytics/posthog-client'
import { GuideCard } from './guide-card'
import { guideIcons, guideTints } from './guide-icons'
import { detectDeviceClass } from './help-rich-text'

const QUICK_PROMPTS = [
  'No sound',
  'Get paid',
  'Join a lesson',
  'Who can see what',
  'Kavi summary',
  'Import students',
]

const AUDIENCE_FILTERS: Array<{ id: HelpAudience | 'all'; label: string }> = [
  { id: 'all', label: 'All guides' },
  { id: 'teaching', label: 'Independent Tutors' },
  { id: 'agency', label: 'Tutoring agencies' },
  { id: 'student', label: 'Students' },
]

export function HelpIndex() {
  const [query, setQuery] = useState('')
  const [audience, setAudience] = useState<HelpAudience | 'all'>('all')
  const inputRef = useRef<HTMLInputElement>(null)

  const hits = useMemo(() => searchArticles(helpArticles, query, audience), [query, audience])
  const searching = query.trim().length > 0 || audience !== 'all'

  // Keyboard shortcut: press "/" anywhere outside inputs to jump straight to Help search.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
      event.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // Debounced, sanitized search analytics (no PII, never tracks empty queries).
  useEffect(() => {
    const normalized = sanitizeHelpQuery(query)
    if (normalized.length < 2) return
    const timer = window.setTimeout(() => {
      track('help_searched', {
        query_normalized: normalized,
        result_count: hits.length,
        audience_filter: audience,
        device_class: detectDeviceClass(),
      })
    }, 800)
    return () => window.clearTimeout(timer)
  }, [query, hits.length, audience])

  const mailtoNoMatch = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
    query.trim() ? `Help question: ${query.trim().slice(0, 60)}` : 'Kanvise help question',
  )}`

  return (
    <>
      {/* Warm product-native search hero */}
      <section className="border-b border-dashboard-outline bg-dashboard-surface">
        <div className="mx-auto max-w-5xl px-5 py-10 sm:py-14">
          <div className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-dashboard-location-text">
              Kanvise Help Centre
            </p>
            <h1 className="mt-2 text-dashboard-page-title font-medium tracking-tight text-dashboard-foreground sm:text-4xl">
              How can we help?
            </h1>
            <p className="mt-3 text-base leading-6 text-dashboard-muted">
              Plain guides for scheduling lessons, getting paid, running an agency and joining the classroom.
            </p>
          </div>

          <div className="mt-6 max-w-2xl">
            <label className="relative block">
              <span className="sr-only">Search help guides</span>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-dashboard-muted"
              />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder='Search by topic or symptom — e.g. "no sound", "get paid", "who can see"'
                className="h-14 w-full rounded-xl border border-dashboard-outline-strong bg-dashboard-surface pl-12 pr-12 text-base text-dashboard-foreground shadow-dashboard-card outline-none placeholder:text-dashboard-muted/75 focus-visible:border-dashboard-primary focus-visible:ring-2 focus-visible:ring-dashboard-primary/20"
              />
              <kbd
                aria-hidden="true"
                className="pointer-events-none absolute right-3.5 top-1/2 hidden -translate-y-1/2 rounded-md border border-dashboard-outline bg-dashboard-surface-subtle px-2 py-0.5 text-xs font-medium text-dashboard-muted sm:inline-block"
              >
                /
              </kbd>
            </label>

            <div className="mt-3 flex flex-wrap items-center gap-2" aria-label="Popular searches">
              <span className="text-xs font-medium text-dashboard-muted">Common:</span>
              {QUICK_PROMPTS.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => setQuery(term)}
                  className="inline-flex min-h-9 items-center rounded-full border border-dashboard-outline bg-dashboard-page px-3 text-xs font-medium text-dashboard-foreground transition hover:border-dashboard-primary/40 hover:bg-dashboard-entity-lesson-tint hover:text-dashboard-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus"
                >
                  {term}
                </button>
              ))}
            </div>
          </div>

          {/* Urgent classroom lifeline */}
          <div className="mt-7 flex flex-col justify-between gap-3 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-page p-4 sm:flex-row sm:items-center sm:px-5">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-dashboard-warning-tint text-dashboard-warning"
              >
                <Wrench className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-dashboard-foreground">
                  About to start a lesson and stuck on sound, camera or a link?
                </p>
                <p className="mt-0.5 text-dashboard-small text-dashboard-muted">
                  Use our symptom-first Classroom help page to fix it in under a minute.
                </p>
              </div>
            </div>
            <Link
              href="/help/classroom-help"
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-dashboard-control bg-dashboard-primary px-4 text-sm font-medium text-white hover:bg-[#241f60] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus"
            >
              Classroom help
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl space-y-12 px-5 py-10 sm:py-12">
        {/* Audience filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Filter guides by audience" className="flex flex-wrap gap-2">
            {AUDIENCE_FILTERS.map((item) => {
              const active = audience === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAudience(item.id)}
                  className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus ${
                    active
                      ? 'border-dashboard-primary bg-dashboard-primary text-white'
                      : 'border-dashboard-outline bg-dashboard-surface text-dashboard-foreground hover:bg-dashboard-surface-hover'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
          {searching ? (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setAudience('all')
              }}
              className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-dashboard-primary underline underline-offset-2"
            >
              Reset filter
            </button>
          ) : null}
        </div>

        <p role="status" className="sr-only">
          {searching ? `${hits.length} ${hits.length === 1 ? 'guide matches' : 'guides match'}` : ''}
        </p>

        {searching ? (
          <section aria-label="Search results" className="space-y-4">
            <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">
              {hits.length > 0
                ? `${hits.length} ${hits.length === 1 ? 'guide' : 'guides'} found`
                : 'No guide matches that yet'}
            </h2>
            {hits.length > 0 ? (
              <ul className="grid gap-4 sm:grid-cols-2">
                {hits.map((hit) => (
                  <li key={hit.article.slug}>
                    <GuideCard guide={hit.article} snippet={hit.matchedSnippet} referrer="help_search" />
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-dashboard-panel border border-dashed border-dashboard-outline-strong bg-dashboard-surface p-8 text-center">
                <LifeBuoy aria-hidden="true" className="mx-auto size-7 text-dashboard-muted" />
                <p className="mt-3 text-base font-medium text-dashboard-foreground">
                  We could not find a guide for &ldquo;{query.trim()}&rdquo;.
                </p>
                <p className="mt-1.5 text-dashboard-small text-dashboard-muted">
                  Try a shorter word like &ldquo;camera&rdquo;, &ldquo;payment&rdquo; or &ldquo;homework&rdquo;, or email us and a person will reply.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <Link
                    href="/help/classroom-help"
                    className="inline-flex min-h-11 items-center rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface px-4 text-sm font-medium text-dashboard-foreground hover:bg-dashboard-surface-hover"
                  >
                    Classroom help
                  </Link>
                  <a
                    href={mailtoNoMatch}
                    className="inline-flex min-h-11 items-center rounded-dashboard-control bg-dashboard-primary px-4 text-sm font-medium text-white hover:bg-[#241f60]"
                  >
                    Email {SUPPORT_EMAIL}
                  </a>
                </div>
              </div>
            )}
          </section>
        ) : (
          <>
            {/* Getting started by role */}
            <section aria-labelledby="getting-started-heading">
              <div className="flex items-center gap-2">
                <Compass aria-hidden="true" className="size-4 text-dashboard-location-text" />
                <h2 id="getting-started-heading" className="text-dashboard-section-title font-medium text-dashboard-foreground">
                  Start with your role
                </h2>
              </div>
              <p className="mt-1 text-dashboard-small text-dashboard-muted">
                Step-by-step paths from sign-up to your first lesson.
              </p>
              <ul className="mt-4 grid gap-4 md:grid-cols-3">
                {gettingStartedPaths.map((path) => {
                  const Icon = guideIcons[path.icon]
                  return (
                    <li key={path.slug}>
                      <Link
                        href={`/help/start/${path.slug}`}
                        className="group flex h-full flex-col rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-5 shadow-dashboard-card transition hover:-translate-y-0.5 hover:border-dashboard-primary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus motion-reduce:transform-none motion-reduce:transition-none"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            aria-hidden="true"
                            className={`flex size-10 items-center justify-center rounded-xl ${guideTints[path.audience]}`}
                          >
                            <Icon className="size-5" />
                          </span>
                          <span className="rounded-full bg-dashboard-surface-subtle px-2.5 py-1 text-xs font-medium text-dashboard-muted">
                            {path.steps.length} steps
                          </span>
                        </div>
                        <p className="mt-4 text-xs font-medium uppercase tracking-[0.12em] text-dashboard-muted">
                          {path.badge}
                        </p>
                        <h3 className="mt-1 text-base font-medium text-dashboard-foreground group-hover:text-dashboard-primary">
                          {path.title}
                        </h3>
                        <p className="mt-1.5 flex-1 text-dashboard-small leading-5 text-dashboard-muted">
                          {path.summary}
                        </p>
                        <span className="mt-4 inline-flex items-center gap-1.5 text-dashboard-small font-medium text-dashboard-primary">
                          Follow path
                          <ArrowRight aria-hidden="true" className="size-4 transition group-hover:translate-x-1 motion-reduce:transition-none" />
                        </span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </section>

            {/* Durable topic collections */}
            <section aria-labelledby="collections-heading" className="space-y-8">
              <div>
                <h2 id="collections-heading" className="text-dashboard-section-title font-medium text-dashboard-foreground">
                  Browse by topic
                </h2>
                <p className="mt-1 text-dashboard-small text-dashboard-muted">
                  Every guide is checked against the live Kanvise app and shows when it was last verified.
                </p>
              </div>
              {helpCollections.map((collection) => {
                const guides = helpArticles.filter((article) => article.collection === collection.id)
                if (!guides.length) return null
                return (
                  <div key={collection.id} className="space-y-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-dashboard-outline pb-2">
                      <div>
                        <h3 className="text-base font-medium text-dashboard-foreground">{collection.title}</h3>
                        <p className="text-dashboard-small text-dashboard-muted">{collection.description}</p>
                      </div>
                      <span className="text-xs font-medium text-dashboard-muted">
                        {guides.length} {guides.length === 1 ? 'guide' : 'guides'}
                      </span>
                    </div>
                    <ul className="grid gap-4 sm:grid-cols-2">
                      {guides.map((guide) => (
                        <li key={guide.slug}>
                          <GuideCard guide={guide} referrer="help_home" />
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </section>
          </>
        )}
      </div>
    </>
  )
}
