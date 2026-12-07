'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle2, Mail, Video, Wrench } from 'lucide-react'
import { ClassroomLink } from '@/components/classroom/classroom-link'
import { classroomSymptoms, SUPPORT_EMAIL, type SymptomId } from '@/content/help'
import { track } from '@/lib/analytics/posthog-client'
import { detectDeviceClass } from './help-rich-text'

export function ClassroomTroubleshooter() {
  const [selectedId, setSelectedId] = useState<SymptomId>('no-sound')
  const selected = classroomSymptoms.find((item) => item.id === selectedId) ?? classroomSymptoms[0]

  useEffect(() => {
    track('help_article_viewed', {
      slug: 'classroom-help',
      collection: 'classroom',
      audience: 'all',
      referrer_surface: new URLSearchParams(window.location.search).get('from') || 'direct',
      device_class: detectDeviceClass(),
    })
  }, [])

  const pickSymptom = (id: SymptomId) => {
    setSelectedId(id)
    track('help_action_clicked', { slug: `classroom-help:${id}`, action: 'symptom_selected' })
  }

  const supportMailto = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
    `Classroom help: ${selected.label}`,
  )}&body=${encodeURIComponent(
    `Symptom: ${selected.label}\nDevice / browser: \nLesson link or time: \n\nWhat happened:\n`,
  )}`

  return (
    <div className="mx-auto max-w-4xl px-5 py-8 sm:py-10">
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
            className="flex size-12 items-center justify-center rounded-2xl bg-dashboard-warning-tint text-dashboard-warning"
          >
            <Wrench className="size-6" />
          </span>
          <span className="rounded-full bg-dashboard-surface-subtle px-3 py-1 text-xs font-medium text-dashboard-muted">
            Tutors, Admins &amp; Students
          </span>
        </div>
        <h1 className="mt-4 text-dashboard-page-title font-medium tracking-tight text-dashboard-foreground sm:text-dashboard-page-title-desktop">
          Fix camera, microphone or connection problems
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-7 text-dashboard-muted">
          Choose what is happening right now for the fastest steps in order. Last verified 7 Dec 2026.
        </p>
      </header>

      {/* Symptom selector */}
      <section aria-labelledby="symptom-picker-heading" className="mt-7">
        <h2 id="symptom-picker-heading" className="text-sm font-medium text-dashboard-foreground">
          1. What is happening right now?
        </h2>
        <div role="tablist" aria-label="Classroom symptoms" className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {classroomSymptoms.map((symptom) => {
            const active = symptom.id === selected.id
            return (
              <button
                key={symptom.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`panel-${symptom.id}`}
                id={`tab-${symptom.id}`}
                onClick={() => pickSymptom(symptom.id)}
                className={`flex min-h-14 flex-col justify-center rounded-dashboard-panel border p-3.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus ${
                  active
                    ? 'border-dashboard-primary bg-dashboard-entity-lesson-tint text-dashboard-foreground shadow-dashboard-card'
                    : 'border-dashboard-outline bg-dashboard-surface text-dashboard-foreground hover:bg-dashboard-surface-hover'
                }`}
              >
                <span className="text-sm font-medium leading-5">{symptom.label}</span>
                <span className="mt-1 text-xs text-dashboard-muted">{symptom.shortHint}</span>
              </button>
            )
          })}
        </div>
      </section>

      {/* Active symptom fix panel */}
      <section
        id={`panel-${selected.id}`}
        role="tabpanel"
        aria-labelledby={`tab-${selected.id}`}
        className="mt-6 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-5 sm:p-6"
      >
        <div className="flex items-start gap-3 rounded-xl bg-dashboard-success-tint/60 p-4 text-sm text-dashboard-foreground">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-dashboard-success" />
          <div>
            <p className="font-medium">Fastest thing to check first</p>
            <p className="mt-0.5 text-dashboard-muted">{selected.fastestFix}</p>
          </div>
        </div>

        <ol className="mt-6 space-y-5">
          {selected.steps.map((step, index) => (
            <li key={step.title} className="relative flex gap-3.5">
              {index < selected.steps.length - 1 ? (
                <span
                  aria-hidden="true"
                  className="absolute bottom-[-1.25rem] left-[0.875rem] top-7 w-px bg-dashboard-outline"
                />
              ) : null}
              <span
                aria-hidden="true"
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-dashboard-primary text-xs font-medium text-white"
              >
                {index + 1}
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="text-base font-medium text-dashboard-foreground">{step.title}</p>
                <p className="mt-1 text-dashboard-small leading-6 text-dashboard-muted">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>

        {selected.browserNotes ? (
          <div className="mt-6 border-t border-dashboard-outline pt-5">
            <h3 className="text-sm font-medium text-dashboard-foreground">Where permissions live in each browser</h3>
            <dl className="mt-3 grid gap-3 sm:grid-cols-3">
              {selected.browserNotes.map((note) => (
                <div key={note.browser} className="rounded-xl border border-dashboard-outline bg-dashboard-page p-3.5">
                  <dt className="text-xs font-medium text-dashboard-foreground">{note.browser}</dt>
                  <dd className="mt-1 text-xs leading-5 text-dashboard-muted">{note.steps}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}

        {selected.followUpSlug ? (
          <div className="mt-5 border-t border-dashboard-outline pt-4">
            <Link
              href={`/help/${selected.followUpSlug}`}
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-dashboard-primary hover:underline"
            >
              Open the full student joining guide
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        ) : null}
      </section>

      {/* Bottom recovery actions */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-5">
          <div className="flex items-center gap-2 text-sm font-medium text-dashboard-foreground">
            <Video aria-hidden="true" className="size-4 text-dashboard-primary" />
            Tutors &amp; Admins: check privately
          </div>
          <p className="mt-1.5 text-dashboard-small text-dashboard-muted">
            Open the private test room to verify your microphone and camera with nobody else inside.
          </p>
          <ClassroomLink
            href="/class/test"
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-dashboard-control border border-dashboard-outline-strong px-4 text-sm font-medium text-dashboard-foreground hover:bg-dashboard-surface-hover"
          >
            Test classroom
            <ArrowRight aria-hidden="true" className="size-4" />
          </ClassroomLink>
        </div>

        <div className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-5">
          <div className="flex items-center gap-2 text-sm font-medium text-dashboard-foreground">
            <Mail aria-hidden="true" className="size-4 text-dashboard-primary" />
            Still stuck?
          </div>
          <p className="mt-1.5 text-dashboard-small text-dashboard-muted">
            Email us with your browser and what happened and a person will help you quickly.
          </p>
          <a
            href={supportMailto}
            onClick={() => track('help_action_clicked', { slug: 'classroom-help', action: 'contact_support' })}
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-dashboard-control bg-dashboard-primary px-4 text-sm font-medium text-white hover:bg-[#241f60]"
          >
            Email {SUPPORT_EMAIL}
          </a>
        </div>
      </div>
    </div>
  )
}
