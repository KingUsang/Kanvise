'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  Info,
  Lightbulb,
  MessageSquare,
  Share2,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react'
import { ClassroomLink } from '@/components/classroom/classroom-link'
import {
  AUDIENCE_LABELS,
  helpCollections,
  SUPPORT_EMAIL,
  type HelpArticle,
  type HelpMatrixCell,
} from '@/content/help'
import { track } from '@/lib/analytics/posthog-client'
import { GuideCard } from './guide-card'
import { guideIcons, guideTints } from './guide-icons'
import { detectDeviceClass, formatVerifiedDate, HelpRichText } from './help-rich-text'
import { HelpVisualFigure } from './help-visual-figure'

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

export function HelpArticleView({
  article,
  related,
  sharePath,
}: {
  article: HelpArticle
  related: HelpArticle[]
  /** Optional dedicated share path such as /help/share/join-your-lesson */
  sharePath?: string
}) {
  const Icon = guideIcons[article.icon]
  const collection = helpCollections.find((item) => item.id === article.collection)
  const ActionLink = article.action?.href.startsWith('/class/') ? ClassroomLink : Link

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
    <div className="mx-auto max-w-5xl px-5 py-8 sm:py-10">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm text-dashboard-muted">
        <Link
          href="/help"
          className="inline-flex min-h-11 items-center gap-1.5 font-medium text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          All guides
        </Link>
        {collection ? (
          <>
            <span aria-hidden="true">/</span>
            <span>{collection.title}</span>
          </>
        ) : null}
      </nav>

      <div className="mt-4 grid gap-10 lg:grid-cols-[minmax(0,68ch)_220px] lg:items-start">
        {/* Main article column */}
        <article className="min-w-0">
          <header>
            <div className="flex flex-wrap items-center gap-3">
              <span
                aria-hidden="true"
                className={`flex size-12 items-center justify-center rounded-2xl ${guideTints[article.audience]}`}
              >
                <Icon className="size-6" />
              </span>
              <span className="rounded-full bg-dashboard-surface-subtle px-3 py-1 text-xs font-medium text-dashboard-muted">
                {AUDIENCE_LABELS[article.audience]}
              </span>
            </div>
            <h1 className="mt-4 text-dashboard-page-title font-medium tracking-tight text-dashboard-foreground sm:text-dashboard-page-title-desktop">
              {article.title}
            </h1>
            <p className="mt-3 text-base leading-7 text-dashboard-muted">
              {article.whyThisMatters}
            </p>
            <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-dashboard-secondary text-dashboard-muted">
              <span>{article.minutes} min read</span>
              <span aria-hidden="true">·</span>
              <span>Last verified {formatVerifiedDate(article.lastVerified)}</span>
              <span aria-hidden="true">·</span>
              <span>{article.owner}</span>
            </p>
          </header>

          {/* Before you start prerequisites */}
          {article.prerequisites && article.prerequisites.length > 0 ? (
            <div className="mt-6 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4 sm:p-5">
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-dashboard-muted">
                Before you start
              </p>
              <ul className="mt-2.5 space-y-1.5 text-dashboard-small leading-6 text-dashboard-foreground">
                {article.prerequisites.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-dashboard-primary" />
                    <span><HelpRichText text={item} /></span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Shareable student guide bar */}
          {article.shareable ? (
            <div className="mt-6 flex flex-col justify-between gap-3 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <Share2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-dashboard-primary" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-dashboard-foreground">
                    Teaching a new student? Send them this page
                  </p>
                  <p className="text-dashboard-small text-dashboard-muted">
                    One link covers joining their lesson and handing in homework — no sign-in needed to read.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void copyShareLink()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-dashboard-control border border-dashboard-outline-strong bg-dashboard-surface px-3.5 text-sm font-medium text-dashboard-foreground hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus"
                >
                  {copied ? <Check aria-hidden="true" className="size-4 text-dashboard-success" /> : <Copy aria-hidden="true" className="size-4" />}
                  {copied ? 'Link copied' : 'Copy link'}
                </button>
                <a
                  href={whatsappShareHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => track('help_action_clicked', { slug: article.slug, action: 'share_whatsapp' })}
                  className="inline-flex min-h-11 items-center gap-2 rounded-dashboard-control bg-dashboard-primary px-3.5 text-sm font-medium text-white hover:bg-[#241f60] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus"
                >
                  <MessageSquare aria-hidden="true" className="size-4" />
                  WhatsApp
                </a>
              </div>
            </div>
          ) : null}

          {/* Mobile jump-to-section menu */}
          {article.sections.length > 1 ? (
            <details className="mt-6 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4 lg:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium text-dashboard-foreground">
                <span>On this page</span>
                <ChevronDown aria-hidden="true" className="size-4 text-dashboard-muted" />
              </summary>
              <ul className="mt-3 space-y-1 border-t border-dashboard-outline pt-3 text-sm">
                {article.sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="inline-flex min-h-10 items-center text-dashboard-muted hover:text-dashboard-primary"
                    >
                      {section.heading}
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          {/* Sections */}
          <div className="mt-8 space-y-6">
            {article.sections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                className="scroll-mt-24 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-5 sm:p-6"
              >
                <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">
                  {section.heading}
                </h2>
                {section.uiPath ? (
                  <p className="mt-2 inline-flex items-center rounded-full border border-dashboard-outline bg-dashboard-page px-3 py-1 text-xs font-medium text-dashboard-muted">
                    {section.uiPath}
                  </p>
                ) : null}
                {section.text ? (
                  <p className="mt-2.5 text-base leading-7 text-dashboard-muted">
                    <HelpRichText text={section.text} />
                  </p>
                ) : null}

                {section.visual ? <HelpVisualFigure visual={section.visual} /> : null}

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
                            <td className="px-4 py-3 align-top font-medium text-dashboard-foreground">{left}</td>
                            <td className="px-4 py-3 align-top">{right}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}

                {section.matrix ? (
                  <div className="mt-5">
                    {/* Desktop matrix table */}
                    <div className="hidden overflow-x-auto rounded-xl border border-dashboard-outline md:block">
                      <table className="w-full border-collapse text-left text-dashboard-small">
                        <caption className="sr-only">{section.matrix.caption}</caption>
                        <thead className="border-b border-dashboard-outline bg-dashboard-surface-subtle text-dashboard-foreground">
                          <tr>
                            <th scope="col" className="px-4 py-3 font-medium">Area</th>
                            {section.matrix.columns.map((col) => (
                              <th key={col} scope="col" className="px-4 py-3 font-medium">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-dashboard-outline bg-dashboard-surface">
                          {section.matrix.rows.map((row) => (
                            <tr key={row.capability}>
                              <td className="px-4 py-3.5 align-top">
                                <span className="block font-medium text-dashboard-foreground">{row.capability}</span>
                                {row.detail ? (
                                  <span className="mt-0.5 block text-xs text-dashboard-muted">{row.detail}</span>
                                ) : null}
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
                    {/* Mobile stacked matrix cards */}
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

                {section.steps ? (
                  <ol className="mt-5 space-y-4">
                    {section.steps.map((step, index) => (
                      <li key={step.text} className="relative flex gap-3.5">
                        {index < section.steps!.length - 1 ? (
                          <span
                            aria-hidden="true"
                            className="absolute bottom-[-1rem] left-[0.875rem] top-7 w-px bg-dashboard-outline"
                          />
                        ) : null}
                        <span
                          aria-hidden="true"
                          className="flex size-7 shrink-0 items-center justify-center rounded-full bg-dashboard-primary text-xs font-medium text-white"
                        >
                          {index + 1}
                        </span>
                        <span className="min-w-0 flex-1 pt-0.5">
                          <span className="block text-base leading-6 text-dashboard-foreground">
                            <HelpRichText text={step.text} />
                          </span>
                          {step.detail ? (
                            <span className="mt-1 block text-dashboard-small leading-5 text-dashboard-muted">
                              <HelpRichText text={step.detail} />
                            </span>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : null}

                {section.tip ? (
                  <div className="mt-5 flex gap-3 rounded-xl bg-dashboard-warning-tint/70 p-3.5 text-dashboard-small leading-6 text-dashboard-foreground">
                    <Lightbulb aria-hidden="true" className="mt-1 size-4 shrink-0 text-dashboard-warning" />
                    <p><HelpRichText text={section.tip} /></p>
                  </div>
                ) : null}

                {section.callout ? (
                  <div
                    className={`mt-5 flex gap-3 rounded-xl border p-4 text-dashboard-small leading-6 ${
                      section.callout.tone === 'warning'
                        ? 'border-dashboard-warning/30 bg-dashboard-warning-tint/60 text-dashboard-foreground'
                        : section.callout.tone === 'info'
                          ? 'border-dashboard-info/25 bg-dashboard-info-tint/70 text-dashboard-foreground'
                          : 'border-dashboard-outline bg-dashboard-page text-dashboard-foreground'
                    }`}
                  >
                    {section.callout.tone === 'warning' ? (
                      <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-dashboard-warning" />
                    ) : (
                      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-dashboard-info" />
                    )}
                    <div className="min-w-0">
                      {section.callout.title ? (
                        <p className="font-medium text-dashboard-foreground">{section.callout.title}</p>
                      ) : null}
                      <p className="mt-0.5 text-dashboard-muted">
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

          {/* Primary in-app shortcut */}
          {article.action ? (
            <div className="mt-6">
              <ActionLink
                href={article.action.href}
                onClick={() => track('help_action_clicked', { slug: article.slug, action: 'open_app_cta' })}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-dashboard-control bg-dashboard-primary px-5 text-sm font-medium text-white hover:bg-[#241f60] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus sm:w-auto"
              >
                {article.action.label}
                <ArrowRight aria-hidden="true" className="size-4" />
              </ActionLink>
            </div>
          ) : null}

          {/* Was this helpful? */}
          <section
            aria-label="Article feedback"
            className="mt-10 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-5"
          >
            {vote === null ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-medium text-dashboard-foreground">Did this guide answer your question?</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => submitVote(true)}
                    className="inline-flex min-h-11 items-center gap-2 rounded-dashboard-control border border-dashboard-outline px-4 text-sm font-medium text-dashboard-foreground hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus"
                  >
                    <ThumbsUp aria-hidden="true" className="size-4" />
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => submitVote(false)}
                    className="inline-flex min-h-11 items-center gap-2 rounded-dashboard-control border border-dashboard-outline px-4 text-sm font-medium text-dashboard-foreground hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus"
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
                      className={`inline-flex min-h-10 items-center rounded-full border px-3.5 text-xs font-medium transition ${
                        reason === item.id
                          ? 'border-dashboard-primary bg-dashboard-primary text-white'
                          : 'border-dashboard-outline bg-dashboard-page text-dashboard-foreground hover:bg-dashboard-surface-hover'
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

          {/* Read next */}
          {related.length > 0 ? (
            <aside aria-labelledby="related-guides" className="mt-10">
              <h2 id="related-guides" className="text-dashboard-section-title font-medium text-dashboard-foreground">
                Read next
              </h2>
              <ul className="mt-4 grid gap-4 sm:grid-cols-2">
                {related.map((item) => (
                  <li key={item.slug}>
                    <GuideCard guide={item} referrer={`related:${article.slug}`} />
                  </li>
                ))}
              </ul>
            </aside>
          ) : null}
        </article>

        {/* Sticky desktop outline */}
        <aside className="hidden lg:sticky lg:top-24 lg:block">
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
          <div className="mt-6 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4 text-dashboard-small">
            <p className="font-medium text-dashboard-foreground">Need a person?</p>
            <p className="mt-1 text-xs leading-5 text-dashboard-muted">
              Email us and include what you were trying to do.
            </p>
            <a
              href={supportHref}
              onClick={() => track('help_action_clicked', { slug: article.slug, action: 'contact_support' })}
              className="mt-3 inline-flex min-h-10 items-center font-medium text-dashboard-primary underline underline-offset-2"
            >
              {SUPPORT_EMAIL}
            </a>
          </div>
        </aside>
      </div>
    </div>
  )
}
