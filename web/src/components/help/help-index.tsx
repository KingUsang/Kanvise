'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ChevronRight, Search, Wrench } from 'lucide-react'
import {
  articlesByCollection,
  helpArticles,
  helpCollections,
  sanitizeHelpQuery,
  searchArticles,
  SUPPORT_EMAIL,
} from '@/content/help'
import { track } from '@/lib/analytics/posthog-client'
import { guideIcons } from './guide-icons'

const QUICK_PROMPTS = [
  'Add a tutor',
  'Import students',
  'Tour of Kanvise',
  'Who can see what',
  'No sound',
]

export function HelpIndex() {
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const trimmed = query.trim()

  const searchHits = useMemo(() => {
    if (!trimmed) return []
    return searchArticles(helpArticles, trimmed)
  }, [trimmed])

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

  useEffect(() => {
    if (trimmed.length < 2) return
    const timer = window.setTimeout(() => {
      track('help_searched', {
        query_sanitized: sanitizeHelpQuery(trimmed),
        result_count: searchHits.length,
        zero_result: searchHits.length === 0,
      })
    }, 650)
    return () => window.clearTimeout(timer)
  }, [trimmed, searchHits.length])

  const populatedCollections = useMemo(
    () =>
      helpCollections
        .map((collection) => ({
          collection,
          articles: articlesByCollection(collection.id),
        }))
        .filter((entry) => entry.articles.length > 0),
    [],
  )

  return (
    <div>
      {/* Clean search hero — no redundant eyebrow text */}
      <section className="border-b border-dashboard-outline bg-dashboard-surface">
        <div className="mx-auto max-w-5xl px-5 py-10 sm:py-12">
          <div className="max-w-2xl">
            <h1 className="text-dashboard-page-title font-medium tracking-tight text-dashboard-foreground sm:text-4xl">
              How can we help?
            </h1>
            <p className="mt-2.5 text-base leading-6 text-dashboard-muted">
              Step-by-step visual guides for running your tutoring on Kanvise — from your first setup to teaching live.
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
                placeholder='Search guides — e.g. "add a tutor", "import students", "permissions"'
                className="h-14 w-full rounded-xl border border-dashboard-outline-strong bg-dashboard-surface pl-12 pr-12 text-base text-dashboard-foreground shadow-dashboard-card outline-none placeholder:text-dashboard-muted/75 focus-visible:border-dashboard-primary focus-visible:ring-2 focus-visible:ring-dashboard-primary/20"
              />
              <kbd
                aria-hidden="true"
                className="pointer-events-none absolute right-3.5 top-1/2 hidden -translate-y-1/2 rounded-md border border-dashboard-outline bg-dashboard-surface-subtle px-2 py-0.5 text-xs font-medium text-dashboard-muted sm:inline-block"
              >
                /
              </kbd>
            </label>

            <div className="mt-3 flex flex-wrap items-center gap-2" aria-label="Common searches">
              <span className="text-xs font-medium text-dashboard-muted">Common:</span>
              {QUICK_PROMPTS.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => setQuery(term)}
                  className="inline-flex min-h-9 items-center rounded-full border border-dashboard-outline bg-dashboard-page px-3 text-xs font-medium text-dashboard-foreground transition hover:border-dashboard-primary/40 hover:bg-dashboard-entity-lesson-tint hover:text-dashboard-primary"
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
                  About to start a lesson and stuck on sound, camera, or a link?
                </p>
                <p className="mt-0.5 text-dashboard-small text-dashboard-muted">
                  Open our 60-second Classroom help troubleshooter for fast device fixes.
                </p>
              </div>
            </div>
            <Link
              href="/help/classroom-help"
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-dashboard-control bg-dashboard-primary px-4 text-sm font-medium text-white hover:bg-[#241f60]"
            >
              Classroom help
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl px-5 py-10">
        {trimmed ? (
          <section aria-live="polite">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">
                {searchHits.length === 0
                  ? `No guides matched "${trimmed}"`
                  : `${searchHits.length} ${searchHits.length === 1 ? 'guide' : 'guides'} for "${trimmed}"`}
              </h2>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-sm font-medium text-dashboard-primary hover:underline"
              >
                Clear search
              </button>
            </div>

            {searchHits.length === 0 ? (
              <div className="mt-5 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-6 text-center">
                <p className="text-base font-medium text-dashboard-foreground">
                  Nothing matched that phrasing yet.
                </p>
                <p className="mt-1.5 text-dashboard-small text-dashboard-muted">
                  Try another word, check{' '}
                  <Link href="/help/classroom-help" className="font-medium text-dashboard-primary underline">
                    Classroom help
                  </Link>
                  , or email{' '}
                  <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-dashboard-primary underline">
                    {SUPPORT_EMAIL}
                  </a>
                  .
                </p>
              </div>
            ) : (
              <ul className="mt-5 divide-y divide-dashboard-outline overflow-hidden rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface">
                {searchHits.map(({ article }) => (
                  <li key={article.slug}>
                    <Link
                      href={`/help/${article.slug}?from=search`}
                      className="group flex items-center justify-between gap-4 px-5 py-4 transition hover:bg-dashboard-page"
                    >
                      <span className="min-w-0">
                        <span className="block text-base font-medium text-dashboard-foreground group-hover:text-dashboard-primary">
                          {article.title}
                        </span>
                        <span className="mt-1 block text-dashboard-small text-dashboard-muted">
                          {article.summary}
                        </span>
                      </span>
                      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-dashboard-muted group-hover:text-dashboard-primary" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : (
          <section aria-labelledby="browse-collections">
            <h2 id="browse-collections" className="text-dashboard-section-title font-medium text-dashboard-foreground">
              Browse by topic
            </h2>
            <p className="mt-1 text-dashboard-small text-dashboard-muted">
              Choose a collection to see every step-by-step guide inside it.
            </p>

            <div className="mt-5 grid gap-5 md:grid-cols-2">
              {populatedCollections.map(({ collection, articles }) => {
                const Icon = guideIcons[collection.icon]
                return (
                  <div
                    key={collection.id}
                    className="flex min-w-0 flex-col rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-5 shadow-dashboard-card transition hover:border-dashboard-outline-strong"
                  >
                    <Link href={`/help/collections/${collection.id}`} className="group flex items-start gap-3.5">
                      <span
                        aria-hidden="true"
                        className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-dashboard-entity-lesson-tint text-dashboard-primary"
                      >
                        <Icon className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-medium text-dashboard-foreground group-hover:text-dashboard-primary">
                            {collection.title}
                          </h3>
                          <span className="shrink-0 text-xs text-dashboard-muted">
                            {articles.length} {articles.length === 1 ? 'article' : 'articles'}
                          </span>
                        </div>
                        <p className="mt-1 text-dashboard-small leading-5 text-dashboard-muted">
                          {collection.description}
                        </p>
                      </div>
                    </Link>

                    <ul className="mt-4 space-y-1 border-t border-dashboard-outline pt-3.5">
                      {articles.slice(0, 4).map((article) => (
                        <li key={article.slug}>
                          <Link
                            href={`/help/${article.slug}`}
                            className="group flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-dashboard-small text-dashboard-foreground transition hover:bg-dashboard-page hover:text-dashboard-primary"
                          >
                            <span className="truncate">{article.title}</span>
                            <ChevronRight
                              aria-hidden="true"
                              className="size-4 shrink-0 text-dashboard-muted transition group-hover:translate-x-0.5 group-hover:text-dashboard-primary"
                            />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
