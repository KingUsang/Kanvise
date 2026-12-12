'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ArrowLeft, CheckCircle2, Mail, Wrench } from 'lucide-react'
import { classroomSymptoms, SUPPORT_EMAIL, type SymptomId } from '@/content/help'
import { track } from '@/lib/analytics/posthog-client'
import { HelpMediaFigure } from './help-media-figure'

export function ClassroomTroubleshooter() {
  const [selectedId, setSelectedId] = useState<SymptomId>('no-sound')
  const selected = classroomSymptoms.find((item) => item.id === selectedId) ?? classroomSymptoms[0]

  const supportHref = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
    `Classroom help: ${selected.label}`,
  )}&body=${encodeURIComponent(
    'Device & browser (e.g. iPhone Safari, Windows Chrome):\n\nWhat happened:\n',
  )}`

  return (
    <div className="mx-auto max-w-4xl px-5 py-8 sm:py-10">
      <nav aria-label="Breadcrumb" className="text-sm text-dashboard-muted">
        <Link
          href="/help"
          className="inline-flex min-h-11 items-center gap-1.5 font-medium text-dashboard-primary hover:underline"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          All collections
        </Link>
      </nav>

      <header className="mt-3 max-w-2xl">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-dashboard-warning-tint px-3 py-1 text-xs font-medium text-dashboard-warning">
          <Wrench aria-hidden="true" className="size-3.5" />
          60-second fixes
        </span>
        <h1 className="mt-3 text-dashboard-page-title font-medium tracking-tight text-dashboard-foreground sm:text-3xl">
          Fix camera, microphone, or join issues
        </h1>
        <p className="mt-2 text-base leading-6 text-dashboard-muted">
          Pick what is happening right now to jump straight to the fastest fix and visual reference for your device.
        </p>
      </header>

      <div
        role="tablist"
        aria-label="What is going wrong?"
        className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-3"
      >
        {classroomSymptoms.map((symptom) => {
          const active = symptom.id === selected.id
          return (
            <button
              key={symptom.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedId(symptom.id)}
              className={`min-h-14 rounded-xl border p-3.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus ${
                active
                  ? 'border-dashboard-primary bg-dashboard-entity-lesson-tint text-dashboard-primary'
                  : 'border-dashboard-outline bg-dashboard-surface text-dashboard-foreground hover:bg-dashboard-surface-hover'
              }`}
            >
              <span className="block text-sm font-medium leading-5">{symptom.label}</span>
              <span className="mt-1 block text-xs leading-4 text-dashboard-muted">
                {symptom.shortHint}
              </span>
            </button>
          )
        })}
      </div>

      <section
        role="tabpanel"
        aria-label={selected.label}
        className="mt-6 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-5 sm:p-6"
      >
        <div className="rounded-xl border border-dashboard-success/25 bg-dashboard-success-tint/60 p-4">
          <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.1em] text-dashboard-success">
            <CheckCircle2 aria-hidden="true" className="size-4" />
            Fastest fix to try first
          </p>
          <p className="mt-1.5 text-sm leading-6 text-dashboard-foreground">{selected.fastestFix}</p>
        </div>

        {selected.media ? (
          <div className="mt-5">
            <HelpMediaFigure media={selected.media} />
          </div>
        ) : null}

        <ol className="mt-6 space-y-6">
          {selected.steps.map((step, index) => (
            <li key={step.title} className="flex gap-3.5">
              <span
                aria-hidden="true"
                className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-dashboard-primary text-xs font-medium text-white"
              >
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-base font-medium text-dashboard-foreground">{step.title}</p>
                <p className="mt-1 text-dashboard-small leading-6 text-dashboard-muted">{step.detail}</p>
                {step.media ? <HelpMediaFigure media={step.media} /> : null}
              </div>
            </li>
          ))}
        </ol>

        {selected.browserNotes ? (
          <div className="mt-6 border-t border-dashboard-outline pt-5">
            <h2 className="text-sm font-medium text-dashboard-foreground">By browser</h2>
            <dl className="mt-3 space-y-2 text-dashboard-small">
              {selected.browserNotes.map((note) => (
                <div key={note.browser} className="rounded-lg bg-dashboard-page px-3.5 py-2.5">
                  <dt className="font-medium text-dashboard-foreground">{note.browser}</dt>
                  <dd className="mt-0.5 text-dashboard-muted">{note.steps}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-dashboard-outline pt-5">
          <a
            href={supportHref}
            onClick={() => track('help_action_clicked', { slug: 'classroom-help', action: 'contact_support' })}
            className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-dashboard-primary hover:underline"
          >
            <Mail aria-hidden="true" className="size-4" />
            Still stuck? Email {SUPPORT_EMAIL}
          </a>
        </div>
      </section>
    </div>
  )
}
