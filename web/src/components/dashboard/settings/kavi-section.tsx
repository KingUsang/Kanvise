'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Columns2 } from 'lucide-react'
import { ModalDialog } from '@/components/ui/dialog'
import {
  type KaviAccountSettings,
  type KaviLevelScheme,
  type KaviSettingsPatch,
  type KaviWritingStyle,
} from '@/lib/kavi/types'
import { toast } from '@/lib/toast'
import {
  AutoChoiceRow,
  AutoToggleRow,
  SAVE_ERROR_COPY,
  SettingRow,
  SettingsCard,
} from './setting-controls'

const STYLE_DETAILS: Array<{
  value: KaviWritingStyle
  label: string
  description: string
  sample: {
    covered: string
    wentWell: string
    workOn: string
  }
}> = [
  {
    value: 'detailed',
    label: 'Detailed',
    description: 'Full sentences in every section, with an example from the lesson',
    sample: {
      covered:
        'Balancing two-step linear equations and checking solutions by substituting back into the original equation.',
      wentWell:
        'You worked through the starter problems steadily and explained why we subtract the same amount from both sides, for example turning 3x + 4 = 19 into 3x = 15 cleanly.',
      workOn:
        'Keep an eye on negative signs when moving terms across the equals sign, such as checking 5 - 2x = 11 step by step before dividing.',
    },
  },
  {
    value: 'structured',
    label: 'Structured',
    description: 'Short bullet points under each section heading. Best for reading on a phone',
    sample: {
      covered: '• Two-step linear equations\n• Checking answers by substitution',
      wentWell:
        '• Set up balance steps cleanly on 3x + 4 = 19\n• Checked answers independently',
      workOn:
        '• Watch negative signs when subtracting terms\n• Practise 5 - 2x = 11 before next lesson',
    },
  },
  {
    value: 'concise',
    label: 'Concise',
    description: 'One or two sentences per section',
    sample: {
      covered: 'Two-step linear equations and substitution checks.',
      wentWell: 'Solved positive two-step equations accurately and checked each result.',
      workOn: 'Practise keeping negative signs steady when isolating x.',
    },
  },
]

const LEVEL_SCHEME_OPTIONS: Array<{ value: KaviLevelScheme; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'jss_ss', label: 'JSS / SS' },
  { value: 'year_1_13', label: 'Year (Year 1 to 13)' },
  { value: 'grade_1_12', label: 'Grade (Grade 1 to 12)' },
]

export function KaviSection({
  settings,
  canManageSettings,
  save,
  highlight,
}: {
  settings: KaviAccountSettings
  canManageSettings: boolean
  save: (patch: KaviSettingsPatch) => Promise<unknown>
  highlight?: string | null
}) {
  const [compareOpen, setCompareOpen] = useState(false)
  const [mobileIndex, setMobileIndex] = useState(0)
  const [mobileSingleView, setMobileSingleView] = useState(false)
  const [savingStyle, setSavingStyle] = useState<KaviWritingStyle | null>(null)
  const [styleError, setStyleError] = useState<string | null>(null)

  const currentStyle =
    STYLE_DETAILS.find((s) => s.value === settings.writing_style) ?? STYLE_DETAILS[1]

  const chooseStyle = async (style: KaviWritingStyle) => {
    if (!canManageSettings || style === settings.writing_style || savingStyle) return
    setSavingStyle(style)
    setStyleError(null)
    try {
      await save({ writing_style: style })
      const chosen = STYLE_DETAILS.find((s) => s.value === style)
      setCompareOpen(false)
      toast.success(`Kavi will use ${chosen?.label ?? style} from now on.`)
    } catch {
      setStyleError(SAVE_ERROR_COPY)
    } finally {
      setSavingStyle(null)
    }
  }

  return (
    <div className="space-y-6">
      <SettingsCard
        id="kavi-style"
        title="Writing style"
        details="One style shapes what Kavi drafts for you: lesson summaries, course plans and homework instructions. A change only affects what Kavi writes from now on."
      >
        <div
          id="row-kavi-style"
          data-highlight={highlight === 'kavi-style' ? 'true' : undefined}
          className={`px-5 py-4 sm:px-6 ${highlight === 'kavi-style' ? 'bg-dashboard-highlight' : ''}`}
        >
          <p className="text-dashboard-small text-dashboard-muted">
            One style shapes what Kavi drafts for you: lesson summaries, course plans and homework
            instructions. A change only affects what Kavi writes from now on.
          </p>

          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
            <div className="overflow-hidden rounded-dashboard-panel border border-dashboard-outline">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-dashboard-outline bg-dashboard-surface-hover text-dashboard-small font-semibold text-dashboard-muted">
                  <tr>
                    <th className="px-4 py-2.5">Style</th>
                    <th className="px-4 py-2.5">What it means</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dashboard-outline">
                  {STYLE_DETAILS.map((item) => (
                    <tr key={item.value}>
                      <td className="px-4 py-2.5 font-semibold text-dashboard-foreground">
                        {item.label}
                      </td>
                      <td className="px-4 py-2.5 text-dashboard-muted">{item.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface-hover/70 p-4">
              <div>
                <span className="inline-flex rounded-full bg-dashboard-primary/10 px-2.5 py-0.5 text-xs font-semibold text-dashboard-primary">
                  In use
                </span>
                <p className="mt-2 text-sm font-semibold text-dashboard-foreground">
                  {currentStyle.label}
                </p>
                <p className="mt-1 text-dashboard-small text-dashboard-muted">
                  {currentStyle.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setStyleError(null)
                  setMobileIndex(
                    Math.max(
                      0,
                      STYLE_DETAILS.findIndex((s) => s.value === settings.writing_style),
                    ),
                  )
                  setCompareOpen(true)
                }}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-dashboard-control border border-dashboard-outline-strong bg-dashboard-surface px-4 text-sm font-semibold text-dashboard-foreground hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-dashboard-focus"
              >
                <Columns2 aria-hidden="true" className="size-4" />
                Compare styles
              </button>
            </div>
          </div>
        </div>
      </SettingsCard>

      <SettingsCard id="kavi-language" title="Language and levels">
        <SettingRow
          id="kavi-language"
          title="Language"
          line="English, written in British spelling. One default for every account."
          highlight={highlight === 'kavi-language'}
        >
          <span className="text-sm font-medium text-dashboard-foreground">English (British)</span>
        </SettingRow>

        <AutoChoiceRow
          id="kavi-levels"
          title="How you name levels (optional)"
          line="Kavi uses these names when it mentions a level."
          value={settings.level_scheme}
          options={LEVEL_SCHEME_OPTIONS}
          disabled={!canManageSettings}
          highlight={highlight === 'kavi-levels'}
          save={(next) => save({ level_scheme: next })}
        />
      </SettingsCard>

      <SettingsCard id="kavi-what" title="What Kavi does">
        <AutoToggleRow
          id="kavi-summaries"
          title="Kavi drafts lesson summaries"
          line="From the recording, or from your lesson notes when you press Draft with Kavi."
          value={settings.draft_lesson_summaries}
          disabled={!canManageSettings}
          highlight={highlight === 'kavi-summaries'}
          save={(next) => save({ draft_lesson_summaries: next })}
        />
        <AutoToggleRow
          id="kavi-suggestions"
          title="Kavi suggestions on the dashboard"
          line="Suggested next steps on your dashboard based on recent lessons."
          value={settings.dashboard_suggestions}
          disabled={!canManageSettings}
          highlight={highlight === 'kavi-suggestions'}
          save={(next) => save({ dashboard_suggestions: next })}
        />
        <AutoToggleRow
          id="kavi-homework-feedback"
          title="Kavi can read handed-in work when you ask for feedback"
          line="Only when you press Draft feedback with Kavi."
          value={settings.read_handed_in_work}
          disabled={!canManageSettings}
          highlight={highlight === 'kavi-homework-feedback'}
          save={(next) => save({ read_handed_in_work: next })}
        />
        <p className="px-5 py-3 text-dashboard-small text-dashboard-muted sm:px-6">
          Kavi only drafts. Nothing reaches your students until you complete, set or send it.
        </p>
      </SettingsCard>

      <SettingsCard id="kavi-data" title="Where your data goes">
        <div
          id="row-kavi-data"
          data-highlight={highlight === 'kavi-data' ? 'true' : undefined}
          className={`space-y-3 px-5 py-4 sm:px-6 ${highlight === 'kavi-data' ? 'bg-dashboard-highlight' : ''}`}
        >
          <p className="text-dashboard-small text-dashboard-muted">
            Kavi runs on two outside services. Named here so tutors and admins know what leaves
            Kanvise.
          </p>
          <div className="overflow-x-auto rounded-dashboard-panel border border-dashboard-outline">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-dashboard-outline bg-dashboard-surface-hover text-dashboard-small font-semibold text-dashboard-muted">
                <tr>
                  <th className="px-4 py-2.5">Service</th>
                  <th className="px-4 py-2.5">What it does</th>
                  <th className="px-4 py-2.5">What is sent</th>
                  <th className="px-4 py-2.5">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-dashboard-outline">
                <tr>
                  <td className="px-4 py-3 font-semibold text-dashboard-foreground">Deepgram</td>
                  <td className="px-4 py-3 text-dashboard-muted">
                    Turns lesson audio into a transcript
                  </td>
                  <td className="px-4 py-3 text-dashboard-muted">The audio of recorded lessons</td>
                  <td className="px-4 py-3 text-dashboard-muted">
                    Only for lessons recorded with every student&apos;s consent
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-semibold text-dashboard-foreground">
                    Anthropic Claude
                  </td>
                  <td className="px-4 py-3 text-dashboard-muted">Writes Kavi&apos;s drafts</td>
                  <td className="px-4 py-3 text-dashboard-muted">
                    Transcript text, a lesson&apos;s lesson notes (only when you press Draft with
                    Kavi on that lesson&apos;s summary), course plan topics, summaries, topic
                    statuses, and handed-in work (only when you ask for feedback)
                  </td>
                  <td className="px-4 py-3 text-dashboard-muted">Each time Kavi drafts</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-dashboard-small text-dashboard-muted">
            <strong className="text-dashboard-foreground">Never sent:</strong> student notes, lesson
            notes for anything other than drafting that lesson&apos;s summary, students&apos; email
            addresses and phone numbers, passwords. Neither service trains on your data.{' '}
            <Link href="/privacy" className="font-semibold text-dashboard-primary underline">
              Read our privacy policy
            </Link>
            .
          </p>
        </div>
      </SettingsCard>

      <ModalDialog
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title="Choose a writing style"
        subtitle="The same sample lesson summary written three ways. A change only affects what Kavi writes from now on."
        size="lg"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 md:hidden">
            <button
              type="button"
              onClick={() =>
                setMobileIndex((idx) => (idx - 1 + STYLE_DETAILS.length) % STYLE_DETAILS.length)
              }
              aria-label="Previous style"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-dashboard-control border border-dashboard-outline"
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </button>
            <span className="text-sm font-semibold text-dashboard-foreground">
              {STYLE_DETAILS[mobileIndex].label} ({mobileIndex + 1} of {STYLE_DETAILS.length})
            </span>
            <button
              type="button"
              onClick={() => setMobileIndex((idx) => (idx + 1) % STYLE_DETAILS.length)}
              aria-label="Next style"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-dashboard-control border border-dashboard-outline"
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </button>
          </div>

          <div className="hidden items-center justify-end gap-2 md:flex">
            <button
              type="button"
              onClick={() => setMobileSingleView((v) => !v)}
              className="inline-flex min-h-11 items-center rounded-dashboard-control border border-dashboard-outline px-3 text-dashboard-small font-medium text-dashboard-muted hover:text-dashboard-foreground"
            >
              {mobileSingleView ? 'Side by side' : 'One at a time'}
            </button>
          </div>

          {styleError ? (
            <p role="alert" className="text-dashboard-small font-medium text-dashboard-danger">
              {styleError}
            </p>
          ) : null}

          <div
            className={`grid gap-4 ${mobileSingleView ? 'grid-cols-1' : 'md:grid-cols-3'}`}
          >
            {STYLE_DETAILS.map((style, index) => {
              const isCurrent = style.value === settings.writing_style
              const hiddenOnMobile = !mobileSingleView && index !== mobileIndex
              const hiddenOnDesktopSingle = mobileSingleView && index !== mobileIndex
              return (
                <div
                  key={style.value}
                  className={`flex flex-col justify-between rounded-dashboard-panel border p-4 ${
                    isCurrent
                      ? 'border-dashboard-primary bg-dashboard-primary/5'
                      : 'border-dashboard-outline bg-dashboard-surface'
                  } ${hiddenOnMobile ? 'max-md:hidden' : ''} ${hiddenOnDesktopSingle ? 'md:hidden' : ''}`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-dashboard-foreground">
                        {style.label}
                      </h3>
                      {isCurrent ? (
                        <span className="rounded-full bg-dashboard-primary/10 px-2 py-0.5 text-xs font-semibold text-dashboard-primary">
                          In use
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-dashboard-small text-dashboard-muted">
                      {style.description}
                    </p>

                    <div className="mt-3 space-y-2.5 border-t border-dashboard-outline pt-3 text-dashboard-small">
                      <div>
                        <p className="font-semibold text-dashboard-foreground">What we covered</p>
                        <p className="whitespace-pre-line text-dashboard-muted">
                          {style.sample.covered}
                        </p>
                      </div>
                      <div>
                        <p className="font-semibold text-dashboard-foreground">What went well</p>
                        <p className="whitespace-pre-line text-dashboard-muted">
                          {style.sample.wentWell}
                        </p>
                      </div>
                      <div>
                        <p className="font-semibold text-dashboard-foreground">What to work on</p>
                        <p className="whitespace-pre-line text-dashboard-muted">
                          {style.sample.workOn}
                        </p>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isCurrent || !canManageSettings || savingStyle !== null}
                    onClick={() => void chooseStyle(style.value)}
                    className={`mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-dashboard-control px-3 text-sm font-semibold ${
                      isCurrent
                        ? 'border border-dashboard-outline bg-dashboard-surface-hover text-dashboard-muted'
                        : 'bg-dashboard-primary text-white disabled:opacity-50'
                    }`}
                  >
                    {isCurrent
                      ? 'Currently in use'
                      : savingStyle === style.value
                        ? 'Saving…'
                        : `Use ${style.label}`}
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      </ModalDialog>
    </div>
  )
}
