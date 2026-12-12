'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Info,
  Lightbulb,
  MessageSquare,
  Share2,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react'
import {
  AUDIENCE_LABELS,
  helpCollections,
  SUPPORT_EMAIL,
  type HelpArticle,
  type HelpJumpLink,
  type HelpMatrixCell,
} from '@/content/help'
import { track } from '@/lib/analytics/posthog-client'
import { HelpDocsShell } from './help-docs-shell'
import { HelpMediaFigure } from './help-media-figure'
import { detectDeviceClass, formatVerifiedDate, HelpRichText } from './help-rich-text'

type FeedbackReason = 'confusing' | 'outdated' | 'missing_info' | 'still_broken'

const FEEDBACK_REASONS: Array<{ id: FeedbackReason; label: string }> = [
  { id: 'confusing', label: 'Hard to follow' },
  { id: 'outdated', label: 'Screen looks different' },
  { id: 'missing_info', label: 'Missing my question' },
  { id: 'still_broken', label: 'Still not working' },
]

function MatrixPill({ cell }: { cell: HelpMatrixCell }) {
  const style =
    cell.state === 'yes'
      ? 'bg-dashboard-success-tint text-dashboard-success'
      : cell.state === 'own'
        ? 'bg-dashboard-info-tint text-dashboard-info'
        : 'bg-dashboard-surface-subtle text-dashboard-muted'
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${style}`}>
      {cell.state === 'yes' ? <Check aria-hidden="true" className="size-3.5 shrink-0" /> : null}
      {cell.state === 'no' ? <X aria-hidden="true" className="size-3.5 shrink-0" /> : null}
      <span>{cell.label}</span>
    </span>
  )
}

function JumpLinkButton({ link, slug }: { link: HelpJumpLink; slug: string }) {
  const isExternal = Boolean(link.external || link.href.startsWith('/dashboard') || link.href.startsWith('/class/') || link.href.startsWith('http'))
  const classes =
    link.variant === 'outline'
      ? 'inline-flex min-h-11 items-center justify-center gap-2 rounded-dashboard-control border border-dashboard-outline-strong bg-dashboard-surface px-4 text-sm font-medium text-dashboard-foreground transition hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus'
      : 'inline-flex min-h-11 items-center justify-center gap-2 rounded-dashboard-control bg-dashboard-primary px-4 text-sm font-medium text-white transition hover:bg-[#241f60] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus'

  if (isExternal) {
    return (
      <a
        href={link.href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => track('help_action_clicked', { slug, action: `jump:${link.href}` })}
        className={classes}
      >
        <span>{link.label}</span>
        <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    )
  }

  return (
    <Link
      href={link.href}
      onClick={() => track('help_action_clicked', { slug, action: `jump:${link.href}` })}
      className={classes}
    >
      <span>{link.label}</span>
      <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
    </Link>
  )
}

export function HelpArticleView({
  article,
  related,
  sharePath,
}: {
  article: HelpArticle
  related: HelpArticle[]
  sharePath?: string
}) {
  const collection = helpCollections.find((item) => item.id === article.collection)

  const [activeSection, setActiveSection] = useState(article.sections[0]?.id ?? '')
  const [copied, setCopied] = useState(false)
  const [vote, setVote] = useState<null | 'yes' | 'no'>(null)
  const [reason, setReason] = useState<FeedbackReason | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    track('help_article_viewed', {
      slug: article.slug,
      collection: article.collection,
      audience: article.audience,
      referrer_surface: params.get('from') || 'direct',
      device_class: detectDeviceClass(),
    })
  }, [article.slug, article.collection, article.audience])

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const headings = article.sections
      .map((section) => document.getElementById(section.id))
      .filter((el): el is HTMLElement => el !== null)
    if (!headings.length) return
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting)
        if (visible?.target.id) setActiveSection(visible.target.id)
      },
      { rootMargin: '-15% 0px -70% 0px', threshold: 0 },
    )
    headings.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [article.sections])

  const buildShareUrl = () => {
    const target = sharePath ?? `/help/${article.slug}`
    if (typeof window === 'undefined') return `https://kanvise.com${target}`
    return `${window.location.origin}${target}`
  }

  async function copyShareLink() {
    try {
      await navigator.clipboard.writeText(buildShareUrl())
      setCopied(true)
      track('help_action_clicked', { slug: article.slug, action: 'share_copy' })
      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      setCopied(false)
    }
  }

  function submitVote(helpful: boolean) {
    setVote(helpful ? 'yes' : 'no')
    track('help_feedback_submitted', {
      slug: article.slug,
      helpful,
      device_class: detectDeviceClass(),
    })
  }

  function submitReason(selected: FeedbackReason) {
    setReason(selected)
    track('help_feedback_submitted', {
      slug: article.slug,
      helpful: false,
      reason: selected,
      device_class: detectDeviceClass(),
    })
  }

  const supportHref = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
    `Help with: ${article.title}`,
  )}&body=${encodeURIComponent(
    `Guide: /help/${article.slug}\n\nWhat I was trying to do:\n\nWhat happened instead:\n`,
  )}`

  const whatsappShareHref = `https://wa.me/?text=${encodeURIComponent(
    `Here is a short guide for joining your Kanvise lesson: ${buildShareUrl()}`,
  )}`

  return (
    <HelpDocsShell activeCollection={article.collection} activeSlug={article.slug}>
      <div className="grid gap-10 xl:grid-cols-[minmax(0,72ch)_200px] xl:items-start">
        {/* Main article column */}
        <article className="min-w-0 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface px-5 py-6 sm:px-9 sm:py-8">
          {/* Breadcrumb */}
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-dashboard-small text-dashboard-muted">
            <Link href="/help" className="font-medium text-dashboard-primary hover:underline">
              All collections
            </Link>
            {collection ? (
              <>
                <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
                <Link
                  href={`/help/collections/${collection.id}`}
                  className="font-medium text-dashboard-primary hover:underline"
                >
                  {collection.title}
                </Link>
              </>
            ) : null}
          </nav>

          <header className="mt-4 border-b border-dashboard-outline pb-6">
            <div className="flex flex-wrap items-center gap-2 text-xs text-dashboard-muted">
              <span className="rounded-full bg-dashboard-surface-subtle px-2.5 py-0.5 font-medium text-dashboard-foreground">
                {AUDIENCE_LABELS[article.audience]}
              </span>
              <span aria-hidden="true">·</span>
              <span>{article.minutes} min read</span>
              <span aria-hidden="true">·</span>
              <span>Updated {formatVerifiedDate(article.lastVerified)}</span>
            </div>
            <h1 className="mt-3 text-dashboard-page-title font-medium tracking-tight text-dashboard-foreground sm:text-3xl">
              {article.title}
            </h1>
            <p className="mt-3 text-base leading-7 text-dashboard-muted">
              <HelpRichText text={article.intro} />
            </p>
          </header>

          {/* Share bar for student guides */}
          {article.shareable ? (
            <div className="mt-6 flex flex-col justify-between gap-3 rounded-xl border border-dashboard-outline bg-dashboard-page p-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <Share2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-dashboard-primary" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-dashboard-foreground">
                    Send this guide straight to a student
                  </p>
                  <p className="text-dashboard-small text-dashboard-muted">
                    No sign-in needed to read.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void copyShareLink()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-dashboard-control border border-dashboard-outline-strong bg-dashboard-surface px-3.5 text-sm font-medium text-dashboard-foreground hover:bg-dashboard-surface-hover"
                >
                  {copied ? <Check aria-hidden="true" className="size-4 text-dashboard-success" /> : <Copy aria-hidden="true" className="size-4" />}
                  {copied ? 'Link copied' : 'Copy link'}
                </button>
                <a
                  href={whatsappShareHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => track('help_action_clicked', { slug: article.slug, action: 'share_whatsapp' })}
                  className="inline-flex min-h-11 items-center gap-2 rounded-dashboard-control bg-dashboard-primary px-3.5 text-sm font-medium text-white hover:bg-[#241f60]"
                >
                  <MessageSquare aria-hidden="true" className="size-4" />
                  WhatsApp
                </a>
              </div>
            </div>
          ) : null}

          {/* Mobile / tablet Table of contents dropdown */}
          {article.sections.length > 1 ? (
            <details className="mt-6 rounded-xl border border-dashboard-outline bg-dashboard-page px-4 py-3 xl:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium text-dashboard-foreground">
                <span>Table of contents</span>
                <ChevronDown aria-hidden="true" className="size-4 text-dashboard-muted" />
              </summary>
              <ul className="mt-3 space-y-1 border-t border-dashboard-outline pt-3 text-sm">
                {article.sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="inline-flex min-h-9 items-center text-dashboard-muted hover:text-dashboard-primary"
                    >
                      {section.heading}
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          {/* Prerequisites */}
          {article.prerequisites && article.prerequisites.length > 0 ? (
            <div className="mt-6 rounded-xl border border-dashboard-outline bg-dashboard-page p-4">
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-dashboard-muted">
                Before you start
              </p>
              <ul className="mt-2 space-y-1.5 text-dashboard-small leading-6 text-dashboard-foreground">
                {article.prerequisites.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-dashboard-primary" />
                    <span><HelpRichText text={item} /></span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Sections */}
          <div className="mt-8 divide-y divide-dashboard-outline">
            {article.sections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                className="scroll-mt-24 py-7 first:pt-0 last:pb-0"
              >
                <h2 className="text-xl font-medium tracking-tight text-dashboard-foreground">
                  {section.heading}
                </h2>
                {section.text ? (
                  <p className="mt-2.5 text-base leading-7 text-dashboard-muted">
                    <HelpRichText text={section.text} />
                  </p>
                ) : null}

                {section.media ? <HelpMediaFigure media={section.media} /> : null}

                {section.steps ? (
                  <ol className="mt-5 space-y-6">
                    {section.steps.map((step, index) => (
                      <li key={`${section.id}-step-${index}`} className="flex gap-3.5">
                        <span
                          aria-hidden="true"
                          className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-dashboard-primary text-xs font-medium text-white"
                        >
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-base leading-6 text-dashboard-foreground">
                            <HelpRichText text={step.text} />
                          </p>
                          {step.detail ? (
                            <p className="mt-1 text-dashboard-small leading-6 text-dashboard-muted">
                              <HelpRichText text={step.detail} />
                            </p>
                          ) : null}
                          {step.media ? <HelpMediaFigure media={step.media} /> : null}
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : null}

                {section.links && section.links.length > 0 ? (
                  <div className="mt-5 flex flex-wrap gap-2.5">
                    {section.links.map((link) => (
                      <JumpLinkButton key={`${link.href}-${link.label}`} link={link} slug={article.slug} />
                    ))}
                  </div>
                ) : null}

                {section.comparison ? (
                  <div className="mt-5 overflow-x-auto rounded-xl border border-dashboard-outline">
                    <table className="w-full border-collapse text-left text-dashboard-small">
                      <caption className="sr-only">{section.comparison.caption}</caption>
                      <thead className="border-b border-dashboard-outline bg-dashboard-surface-subtle text-dashboard-foreground">
                        <tr>
                          {section.comparison.columns.map((col) => (
                            <th key={col} scope="col" className="px-4 py-3 font-medium">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-dashboard-outline bg-dashboard-surface text-dashboard-muted">
                        {section.comparison.rows.map(([left, right], rowIndex) => (
                          <tr key={rowIndex}>
                            <td className="px-4 py-3 align-top font-medium text-dashboard-foreground">
                              <HelpRichText text={left} />
                            </td>
                            <td className="px-4 py-3 align-top">
                              <HelpRichText text={right} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}

                {section.matrix ? (
                  <div className="mt-5">
                    <div className="hidden overflow-x-auto rounded-xl border border-dashboard-outline md:block">
                      <table className="w-full border-collapse text-left text-dashboard-small">
                        <caption className="sr-only">{section.matrix.caption}</caption>
                        <thead className="border-b border-dashboard-outline bg-dashboard-surface-subtle text-dashboard-foreground">
                          <tr>
                            <th scope="col" className="px-4 py-3 font-medium">Area</th>
                            {section.matrix.columns.map((col) => (
                              <th key={col} scope="col" className="px-4 py-3 font-medium">{col}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-dashboard-outline bg-dashboard-surface">
                          {section.matrix.rows.map((row) => (
                            <tr key={row.capability}>
                              <td className="px-4 py-3.5 align-top">
                                <span className="block font-medium text-dashboard-foreground">{row.capability}</span>
                                {row.detail ? <span className="mt-0.5 block text-xs text-dashboard-muted">{row.detail}</span> : null}
                              </td>
                              {row.values.map((cell, idx) => (
                                <td key={idx} className="px-4 py-3.5 align-top">
                                  <MatrixPill cell={cell} />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <ul className="space-y-3 md:hidden">
                      {section.matrix.rows.map((row) => (
                        <li key={row.capability} className="rounded-xl border border-dashboard-outline bg-dashboard-page p-4">
                          <p className="font-medium text-dashboard-foreground">{row.capability}</p>
                          {row.detail ? <p className="mt-0.5 text-xs text-dashboard-muted">{row.detail}</p> : null}
                          <dl className="mt-3 space-y-2 border-t border-dashboard-outline pt-3 text-xs">
                            {section.matrix!.columns.map((col, idx) => (
                              <div key={col} className="flex items-center justify-between gap-2">
                                <dt className="text-dashboard-muted">{col}</dt>
                                <dd><MatrixPill cell={row.values[idx]} /></dd>
                              </div>
                            ))}
                          </dl>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {section.callout ? (
                  <div
                    className={`mt-5 flex gap-3 rounded-xl border p-4 text-dashboard-small leading-6 ${
                      section.callout.tone === 'warning'
                        ? 'border-dashboard-warning/30 bg-dashboard-warning-tint/55 text-dashboard-foreground'
                        : section.callout.tone === 'tip'
                          ? 'border-dashboard-primary/20 bg-dashboard-entity-lesson-tint/50 text-dashboard-foreground'
                          : 'border-dashboard-info/25 bg-dashboard-info-tint/60 text-dashboard-foreground'
                    }`}
                  >
                    {section.callout.tone === 'warning' ? (
                      <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-dashboard-warning" />
                    ) : section.callout.tone === 'tip' ? (
                      <Lightbulb aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-dashboard-primary" />
                    ) : (
                      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-dashboard-info" />
                    )}
                    <div className="min-w-0">
                      {section.callout.title ? (
                        <p className="font-medium text-dashboard-foreground">{section.callout.title}</p>
                      ) : null}
                      <p className={section.callout.title ? 'mt-0.5 text-dashboard-muted' : 'text-dashboard-foreground'}>
                        <HelpRichText text={section.callout.body} />
                      </p>
                    </div>
                  </div>
                ) : null}

                {section.faqs ? (
                  <div className="mt-4 divide-y divide-dashboard-outline">
                    {section.faqs.map((faq) => (
                      <details key={faq.q} className="group py-3 first:pt-1 last:pb-0">
                        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-base font-medium text-dashboard-foreground">
                          <span>{faq.q}</span>
                          <ChevronDown
                            aria-hidden="true"
                            className="size-4 shrink-0 text-dashboard-muted transition group-open:rotate-180 motion-reduce:transition-none"
                          />
                        </summary>
                        <p className="mt-2 pb-1 text-dashboard-small leading-6 text-dashboard-muted">
                          <HelpRichText text={faq.a} />
                        </p>
                      </details>
                    ))}
                  </div>
                ) : null}
              </section>
            ))}
          </div>

          {/* Related articles — clean compact list */}
          {related.length > 0 ? (
            <aside aria-labelledby="related-articles" className="mt-10 border-t border-dashboard-outline pt-7">
              <h2 id="related-articles" className="text-base font-medium text-dashboard-foreground">
                Related articles
              </h2>
              <ul className="mt-3 divide-y divide-dashboard-outline rounded-xl border border-dashboard-outline">
                {related.map((item) => (
                  <li key={item.slug}>
                    <Link
                      href={`/help/${item.slug}`}
                      className="group flex items-center justify-between gap-3 px-4 py-3 text-sm transition hover:bg-dashboard-page"
                    >
                      <span className="font-medium text-dashboard-foreground group-hover:text-dashboard-primary">
                        {item.title}
                      </span>
                      <ChevronRight
                        aria-hidden="true"
                        className="size-4 shrink-0 text-dashboard-muted transition group-hover:translate-x-0.5 group-hover:text-dashboard-primary"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </aside>
          ) : null}

          {/* Lightweight feedback bar */}
          <section
            aria-label="Article feedback"
            className="mt-8 rounded-xl bg-dashboard-page p-5"
          >
            {vote === null ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-medium text-dashboard-foreground">
                  Did this answer your question?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => submitVote(true)}
                    className="inline-flex min-h-10 items-center gap-2 rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface px-4 text-sm font-medium text-dashboard-foreground hover:bg-dashboard-surface-hover"
                  >
                    <ThumbsUp aria-hidden="true" className="size-4" />
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => submitVote(false)}
                    className="inline-flex min-h-10 items-center gap-2 rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface px-4 text-sm font-medium text-dashboard-foreground hover:bg-dashboard-surface-hover"
                  >
                    <ThumbsDown aria-hidden="true" className="size-4" />
                    Not really
                  </button>
                </div>
              </div>
            ) : vote === 'yes' ? (
              <p role="status" className="text-sm font-medium text-dashboard-success">
                Glad that helped. Thanks for letting us know.
              </p>
            ) : (
              <div className="space-y-3">
                <p role="status" className="text-sm font-medium text-dashboard-foreground">
                  Thanks — what was missing or unclear?
                </p>
                <div className="flex flex-wrap gap-2">
                  {FEEDBACK_REASONS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={reason === item.id}
                      onClick={() => submitReason(item.id)}
                      className={`inline-flex min-h-9 items-center rounded-full border px-3.5 text-xs font-medium transition ${
                        reason === item.id
                          ? 'border-dashboard-primary bg-dashboard-primary text-white'
                          : 'border-dashboard-outline bg-dashboard-surface text-dashboard-foreground hover:bg-dashboard-surface-hover'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <p className="text-dashboard-small text-dashboard-muted">
                  Still stuck?{' '}
                  <a
                    href={supportHref}
                    onClick={() => track('help_action_clicked', { slug: article.slug, action: 'contact_support' })}
                    className="font-medium text-dashboard-primary underline underline-offset-2"
                  >
                    Email {SUPPORT_EMAIL}
                  </a>{' '}
                  and a person will help you.
                </p>
              </div>
            )}
          </section>
        </article>

        {/* Sticky right outline */}
        <aside className="hidden xl:sticky xl:top-24 xl:block">
          {article.sections.length > 1 ? (
            <nav aria-label="On this page" className="space-y-2 border-l border-dashboard-outline pl-4">
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-dashboard-muted">
                On this page
              </p>
              <ul className="space-y-1 text-dashboard-small">
                {article.sections.map((section) => {
                  const active = activeSection === section.id
                  return (
                    <li key={section.id} className="relative">
                      {active ? (
                        <span
                          aria-hidden="true"
                          className="absolute -left-[17px] inset-y-1 w-[3px] rounded-r-full bg-dashboard-location"
                        />
                      ) : null}
                      <a
                        href={`#${section.id}`}
                        className={`block py-1.5 leading-5 transition ${
                          active
                            ? 'font-medium text-dashboard-foreground'
                            : 'text-dashboard-muted hover:text-dashboard-primary'
                        }`}
                      >
                        {section.heading}
                      </a>
                    </li>
                  )
                })}
              </ul>
            </nav>
          ) : null}

          <div className="mt-6 rounded-xl border border-dashboard-outline bg-dashboard-surface p-4 text-dashboard-small">
            <p className="font-medium text-dashboard-foreground">Need a person?</p>
            <p className="mt-1 text-xs leading-5 text-dashboard-muted">
              Tell us what you were trying to do and we will reply personally.
            </p>
            <a
              href={supportHref}
              onClick={() => track('help_action_clicked', { slug: article.slug, action: 'contact_support' })}
              className="mt-2.5 inline-flex min-h-9 items-center font-medium text-dashboard-primary underline underline-offset-2"
            >
              {SUPPORT_EMAIL}
            </a>
          </div>
        </aside>
      </div>
    </HelpDocsShell>
  )
}
