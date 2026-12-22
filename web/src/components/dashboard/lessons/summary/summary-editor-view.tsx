'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { Plus } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button, LinkButton } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ModalDialog } from '@/components/ui/dialog'
import { fieldControlClassName } from '@/components/ui/field'
import { PageHeader } from '@/components/ui/page-header'
import { SaveStatus } from '@/components/ui/save-status'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { UnderlineTabs } from '@/components/ui/tabs'
import { ErrorState } from '@/components/dashboard/async-states'
import type { FieldState } from '@/lib/offline/save-queue'
import { lessonPersonName, type LessonDetail } from '@/lib/lessons-api'
import type { HomeworkSummaryItem, StaffSummary, SummaryMark, SummaryStudent } from '@/lib/lesson-summary-api'
import type { LessonSummaryDraft } from '@/lib/kavi/types'
import { formatDay, viewerZone } from '@/lib/lessons-format'
import {
  editedText, MARK_LABEL, markKey, SUMMARY_HOMEWORK_ENABLED, viewFor, WENT_WELL_PLACEHOLDER, WORK_ON_PLACEHOLDER,
  type Draft, type StudentNote,
} from './summary-model'
import { SummaryPreviewDialog } from './summary-preview'

export type EditorState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'notFound' }
  | { kind: 'ready'; data: StaffSummary; lesson: LessonDetail }

const quiet = 'inline-flex min-h-11 items-center gap-1 rounded-dashboard-control px-2 text-dashboard-small font-medium text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus'

export const SUMMARY_OFFLINE_NOTE = "You're offline. Keep this page open and it saves when you're back online."
export const COMPLETE_OFFLINE_REASON = "You're offline. You can complete the summary when you're back online."

export function SummaryEditorSkeleton() {
  return (
    <>
      <h1 className="sr-only">Lesson summary</h1>
      <SkeletonGroup label="Loading the summary" className="space-y-5">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-5 w-72 max-w-full" />
        <Skeleton className="h-40 w-full rounded-dashboard-panel" />
        <Skeleton className="h-32 w-full rounded-dashboard-panel" />
        <Skeleton className="h-32 w-full rounded-dashboard-panel" />
      </SkeletonGroup>
    </>
  )
}

function Section({ id, title, children, invalid = false, hint, kaviDrafted = false }: {
  id: string
  title: string
  children: ReactNode
  invalid?: boolean
  hint?: string
  kaviDrafted?: boolean
}) {
  return (
    <Card
      role="region"
      aria-labelledby={id}
      className={
        invalid
          ? 'border-dashboard-danger ring-1 ring-dashboard-danger'
          : kaviDrafted
            ? 'border-dashboard-primary/40'
            : ''
      }
      data-invalid={invalid ? 'true' : undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="text-dashboard-section-title font-medium text-dashboard-foreground">{title}</h2>
        {kaviDrafted ? <Badge tone="info">Kavi&apos;s draft</Badge> : null}
      </div>
      {hint ? <p className="mt-1 text-dashboard-small text-dashboard-muted">{hint}</p> : null}
      <div className="mt-3 space-y-3">{children}</div>
    </Card>
  )
}

export function HomeworkSummarySlot({ items, onSet }: { items: HomeworkSummaryItem[]; onSet: () => void }) {
  return items.length > 0 ? (
    <ul className="space-y-2">
      {items.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2"><Link href={`/dashboard/homework/${item.id}`} className="font-medium text-dashboard-primary hover:underline">{item.title}</Link><span className="text-dashboard-small text-dashboard-muted">{item.status === 'closed' ? 'Closed' : item.status === 'past_due' ? 'Past due' : 'Open'}</span></li>)}
    </ul>
  ) : <div className="space-y-2"><p className="text-dashboard-muted">No homework is linked to this lesson.</p><Button variant="outline" onClick={onSet}>Set homework</Button></div>
}

function TextBox({ id, label, value, onChange, placeholder }: { id: string; label: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <>
      <label className="sr-only" htmlFor={id}>{label}</label>
      <textarea id={id} className={`${fieldControlClassName} min-h-32`} rows={5} maxLength={5000} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} />
    </>
  )
}

function MarkChoice({ value, onChange, label }: { value: SummaryMark | undefined; onChange: (mark: SummaryMark | undefined) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {(['got_it', 'needs_more_work'] as const).map((mark) => (
        <button
          key={mark}
          type="button"
          aria-pressed={value === mark}
          onClick={() => onChange(value === mark ? undefined : mark)}
          className={`inline-flex min-h-11 items-center rounded-full border px-4 text-dashboard-small font-medium focus-visible:outline-2 focus-visible:outline-dashboard-focus ${value === mark ? 'border-dashboard-primary bg-dashboard-primary/10 text-dashboard-primary' : 'border-dashboard-outline text-dashboard-foreground'}`}
        >
          {MARK_LABEL[mark]}
        </button>
      ))}
    </div>
  )
}

/** The dialog behind "+ Add something else we covered": a search over the plan's topics, plus a line of free text. */
export function AddCoveredDialog({ open, topics, onClose, onTopic, onText }: {
  open: boolean
  topics: StaffSummary['topics']
  onClose: () => void
  onTopic: (id: string) => void
  onText: (text: string) => void
}) {
  const [query, setQuery] = useState('')
  const [text, setText] = useState('')
  const shown = topics.filter((topic) => `${topic.title} ${topic.module_title}`.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <ModalDialog open={open} onClose={onClose} size="sm" title="Add something else we covered" subtitle={topics.length > 0 ? 'Pick a topic from the course plan, or write your own.' : 'Write what else you covered.'} footer={<Button variant="outline" onClick={onClose}>Done</Button>}>
      <div className="space-y-4">
        {topics.length > 0 ? (
          <div className="space-y-2">
            <label htmlFor="covered-search" className="block text-sm font-medium text-dashboard-foreground">Search the course plan</label>
            <input id="covered-search" type="search" className={fieldControlClassName} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search topics" />
            {shown.length === 0 ? <p className="text-dashboard-small text-dashboard-muted">No topics match.</p> : (
              <ul className="max-h-56 overflow-y-auto">
                {shown.map((topic) => (
                  <li key={topic.id}>
                    <button type="button" onClick={() => onTopic(topic.id)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-dashboard-control px-2 text-left hover:bg-dashboard-surface-subtle focus-visible:outline-2 focus-visible:outline-dashboard-focus">
                      <span className="min-w-0"><span className="block truncate font-medium text-dashboard-foreground">{topic.title}</span>{topic.module_title ? <span className="block truncate text-dashboard-secondary text-dashboard-muted">{topic.module_title}</span> : null}</span>
                      <Plus aria-hidden="true" className="size-4 shrink-0" /><span className="sr-only">Add</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
        <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); if (text.trim()) { onText(text.trim()); setText('') } }}>
          <label htmlFor="covered-text" className="block text-sm font-medium text-dashboard-foreground">Something not on the plan</label>
          <input id="covered-text" className={fieldControlClassName} maxLength={200} value={text} onChange={(event) => setText(event.target.value)} placeholder="e.g. Checking answers by substitution" />
          <Button type="submit" variant="outline" disabled={!text.trim()}>Add</Button>
        </form>
      </div>
    </ModalDialog>
  )
}

export type SummaryEditorProps = {
  state: EditorState
  draft: Draft
  onDraft: (next: Draft | ((current: Draft) => Draft)) => void
  saveState: FieldState
  savedAt: Date | null
  online: boolean
  onRetrySave: () => void
  onRetry: () => void
  /** Pressing Complete with something missing shows the message and highlights the section. */
  problem: { message: string; covered: boolean; comment: boolean } | null
  completing: boolean
  onComplete: () => void
  onNoSummary: () => void
  /** The Lesson notes editor (the one record shared with the classroom and the lesson page). */
  notes: ReactNode
  /** Step 7 supplies the Homework section here. Not drawn while SUMMARY_HOMEWORK_ENABLED is off. */
  homeworkSlot?: ReactNode
  previewOpen?: boolean
  kaviTopSlot?: ReactNode
  kaviCoveredPicks?: LessonSummaryDraft['covered_topic_picks']
  kaviWentWellDrafted?: boolean
  kaviWentWellSuggestion?: { text: string; onUse: () => void } | null
  kaviWorkOnDrafted?: boolean
  kaviWorkOnSuggestion?: { text: string; onUse: () => void } | null
  kaviHomeworkSuggestion?: { title: string; instructions: string; onUse: () => void } | null
  notesOpenRequest?: number
}

export type DraftUpdate = Draft | ((current: Draft) => Draft)

/** Summary editor (08 SM-01). Autosaves; the container owns the saving. */
export function SummaryEditorView(props: SummaryEditorProps) {
  const { state } = props
  if (state.kind === 'loading') return <SummaryEditorSkeleton />
  if (state.kind === 'error') {
    return (
      <>
        <h1 className="sr-only">Lesson summary</h1>
        <ErrorState message={props.online ? "We couldn't load the summary." : "You're offline. Reconnect to load the summary."} onRetry={props.onRetry} />
      </>
    )
  }
  if (state.kind === 'notFound') {
    return (
      <section className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface px-4 py-14 text-center">
        <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">We couldn&apos;t find this lesson.</h1>
        <p className="mt-1 text-dashboard-muted">It may have been removed, or it may not be one of your lessons.</p>
        <LinkButton className="mt-4" href="/dashboard/lessons" variant="outline">Back to lessons</LinkButton>
      </section>
    )
  }
  return <EditorReady {...props} data={state.data} lesson={state.lesson} />
}

function Unavailable({ lesson, data }: { lesson: LessonDetail; data: StaffSummary }) {
  const href = `/dashboard/lessons/${lesson.id}`
  const text = data.state === 'missed' ? 'This lesson was marked missed, so it has no summary.'
    : data.state === 'closed' ? 'This lesson was closed without a summary.'
      : "This lesson hasn't ended yet. You can write the summary when it has."
  return (
    <section className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface px-4 py-14 text-center">
      <h1 className="text-dashboard-section-title font-medium text-dashboard-foreground">Lesson summary</h1>
      <p className="mt-1 text-dashboard-muted">{text}</p>
      <LinkButton className="mt-4" href={href} variant="outline">Back to the lesson</LinkButton>
    </section>
  )
}

function EditorReady({
  data,
  lesson,
  draft,
  onDraft,
  saveState,
  savedAt,
  online,
  onRetrySave,
  problem,
  completing,
  onComplete,
  onNoSummary,
  notes,
  homeworkSlot,
  kaviTopSlot,
  kaviCoveredPicks = [],
  kaviWentWellDrafted = false,
  kaviWentWellSuggestion = null,
  kaviWorkOnDrafted = false,
  kaviWorkOnSuggestion = null,
  kaviHomeworkSuggestion = null,
  notesOpenRequest = 0,
}: SummaryEditorProps & { data: StaffSummary; lesson: LessonDetail }) {
  const [adding, setAdding] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [notesOpen, setNotesOpen] = useState(data.notes.body.trim().length > 0)
  useEffect(() => {
    if (notesOpenRequest > 0) setNotesOpen(true)
  }, [notesOpenRequest])
  const included = data.students.filter((student) => student.included)
  const group = data.students.length > 1
  const [activeStudent, setActiveStudent] = useState(included[0]?.id ?? '')
  const [differentWorkOn, setDifferentWorkOn] = useState(() => Object.values(draft.students).some((note) => note.work_on.trim()))
  const topicsById = useMemo(() => new Map(data.topics.map((topic) => [topic.id, topic])), [data.topics])
  const tickedFromLesson = useMemo(() => new Set(data.ticked_in_lesson_topic_ids), [data.ticked_in_lesson_topic_ids])
  const linkedTopicId = lesson.topic?.id ?? null

  if (data.state !== 'closed' && data.state !== 'awaiting' && data.state !== 'complete') return <Unavailable lesson={lesson} data={data} />

  const untickedKaviPicks = kaviCoveredPicks.filter((pick) => {
    if (pick.topic_id && topicsById.has(pick.topic_id)) {
      return !draft.topicIds.includes(pick.topic_id)
    }
    return !draft.extra.includes(pick.label)
  })

  const acceptKaviPick = (pick: LessonSummaryDraft['covered_topic_picks'][number]) => {
    if (pick.topic_id && topicsById.has(pick.topic_id)) {
      setTopic(pick.topic_id, true)
    } else {
      onDraft((current) => ({
        ...current,
        extra: current.extra.includes(pick.label)
          ? current.extra
          : [...current.extra, pick.label].slice(0, 20),
      }))
    }
  }

  const complete = data.state === 'complete'
  const offlineReason = online ? undefined : COMPLETE_OFFLINE_REASON
  const shownRows = [...new Set([...(linkedTopicId ? [linkedTopicId] : []), ...draft.topicIds])].filter((id) => topicsById.has(id))
  const addable = data.topics.filter((topic) => !draft.topicIds.includes(topic.id))
  const activeId = group && draft.perStudent ? (included.some((student) => student.id === activeStudent) ? activeStudent : included[0]?.id ?? '') : ''
  const note = (studentId: string): StudentNote => draft.students[studentId] ?? { went_well: '', work_on: '', include_anyway: false }
  const setNote = (studentId: string, patch: Partial<StudentNote>) => onDraft((current) => ({
    ...current,
    students: { ...current.students, [studentId]: { ...(current.students[studentId] ?? { went_well: '', work_on: '', include_anyway: false }), ...patch } },
  }))
  const setTopic = (id: string, ticked: boolean) => onDraft((current) => ({
    ...current,
    topicIds: ticked ? [...new Set([...current.topicIds, id])] : current.topicIds.filter((value) => value !== id),
  }))
  const setMark = (topicId: string, studentId: string, mark: SummaryMark | undefined) => {
    onDraft((current) => {
      const marks = { ...current.marks }
      if (mark) marks[markKey(topicId, studentId)] = mark
      else delete marks[markKey(topicId, studentId)]
      return { ...current, marks }
    })
  }
  const markRows: SummaryStudent[] = group && draft.perStudent ? included.filter((student) => student.id === activeId) : included
  const done = (studentId: string) => Boolean(note(studentId).went_well.trim() || note(studentId).work_on.trim())
  const title = lesson.topic?.title || lesson.title
  const dateText = formatDay(lesson.scheduled_at, viewerZone())
  const previewStudentId = group ? (activeId || included[0]?.id || null) : (included[0]?.id ?? null)
  const absent = data.students.filter((student) => !student.joined && !data.nobody_came)

  const actions = (
    <>
      <Button variant="outline" onClick={() => setPreviewing(true)}>Preview</Button>
      {complete
        ? <LinkButton href={`/dashboard/lessons/${lesson.id}?tab=summary`} variant="primary">Back to the lesson</LinkButton>
        : <Button variant="primary" onClick={onComplete} pending={completing} disabledReason={offlineReason}>Complete</Button>}
    </>
  )

  return (
    <div className="space-y-5 pb-24 md:pb-0">
      <PageHeader
        title="Lesson summary"
        description={<>{title} · {dateText}{lesson.course ? <> · <Link href={`/dashboard/courses/${lesson.course.id}`} className="font-medium hover:underline">{lesson.course.name}</Link></> : null}</>}
        phonePrimary="fab"
        secondaryActions={complete ? [] : [{ label: 'Preview', onSelect: () => setPreviewing(true) }]}
        primaryAction={complete
          ? <LinkButton href={`/dashboard/lessons/${lesson.id}?tab=summary`} variant="primary">Back to the lesson</LinkButton>
          : <Button variant="primary" onClick={onComplete} pending={completing} disabledReason={offlineReason}>Complete</Button>}
        menuItems={complete ? [{ label: 'Preview', onSelect: () => setPreviewing(true) }] : [{ label: 'No summary needed', onSelect: onNoSummary }]}
      />

      <div className="flex min-h-6 flex-wrap items-center gap-3">
        <SaveStatus state={saveState} savedAt={savedAt} onRetry={onRetrySave} />
        {complete && data.summary?.edited_at ? <span className="text-dashboard-small text-dashboard-muted">{editedText(data.summary.edited_at, viewerZone())}</span> : null}
        {!online ? <span className="text-dashboard-small text-dashboard-muted">{SUMMARY_OFFLINE_NOTE}</span> : null}
      </div>

      {data.state === 'closed' ? (
        <Alert tone="info">This lesson was closed without a summary. Saving a summary here reopens it.</Alert>
      ) : null}
      {complete ? <Alert tone="info">This summary is complete. Changes save as you type, and your student sees the latest version.</Alert> : null}
      {problem ? <Alert role="alert">{problem.message}</Alert> : null}
      {kaviTopSlot}

      {group || absent.length > 0 ? (
        <Card aria-label="Who it's for" className="space-y-3">
          {group ? (
            <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium text-dashboard-foreground">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-[var(--dashboard-primary)]"
                checked={!draft.perStudent}
                onChange={(event) => onDraft((current) => ({ ...current, perStudent: !event.target.checked }))}
              />
              Same summary for everyone
            </label>
          ) : null}
          {group && draft.perStudent && included.length > 0 ? (
            <UnderlineTabs
              label="Students"
              idPrefix="summary-student"
              value={activeId}
              onChange={setActiveStudent}
              items={included.map((student) => ({ id: student.id, label: lessonPersonName(student), badge: done(student.id) ? <span role="img" aria-label="done" className="ml-1.5 inline-block size-2 rounded-full bg-dashboard-primary" /> : null }))}
            />
          ) : null}
          {!group && included[0] ? (
            <div className="flex items-center gap-3"><Avatar name={lessonPersonName(included[0])} size="sm" /><span className="font-medium text-dashboard-foreground">{lessonPersonName(included[0])}</span></div>
          ) : null}
          {absent.length > 0 ? (
            <ul className="space-y-1">
              {absent.map((student) => (
                <li key={student.id} className="flex flex-wrap items-center gap-3 text-dashboard-muted">
                  <Avatar name={lessonPersonName(student)} size="sm" />
                  <span>{lessonPersonName(student)} <span className="text-dashboard-secondary">· Didn&apos;t join</span></span>
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-dashboard-small font-medium text-dashboard-foreground">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0 accent-[var(--dashboard-primary)]"
                      checked={note(student.id).include_anyway}
                      onChange={(event) => setNote(student.id, { include_anyway: event.target.checked })}
                    />
                    Include {student.first_name || 'them'} anyway
                  </label>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      ) : null}

      <Section id="summary-covered" title="What we covered" invalid={Boolean(problem && !problem.covered)}>
        {shownRows.length === 0 && draft.extra.length === 0 ? (
          <p className="text-dashboard-muted">Nothing ticked yet. Tick what you covered, or add it below. Nothing starts ticked unless you ticked it in the classroom.</p>
        ) : null}
        <ul className="space-y-3">
          {shownRows.map((id) => {
            const topic = topicsById.get(id) as StaffSummary['topics'][number]
            const ticked = draft.topicIds.includes(id)
            return (
              <li key={id} className="rounded-dashboard-control border border-dashboard-outline p-3">
                <label className="flex min-h-11 cursor-pointer items-start gap-3">
                  <input type="checkbox" className="mt-1 size-5 shrink-0 accent-[var(--dashboard-primary)]" checked={ticked} onChange={(event) => setTopic(id, event.target.checked)} />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-medium text-dashboard-foreground">{topic.title}</span>
                    {tickedFromLesson.has(id) ? <span className="block text-dashboard-secondary font-medium text-dashboard-primary">Ticked in the lesson</span> : null}
                    {topic.objectives.length > 0 ? (
                      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-dashboard-small text-dashboard-muted">
                        {topic.objectives.map((objective) => <li key={objective.id}>{objective.text}{objective.ticked_in_lesson ? ' (ticked in the lesson)' : ''}</li>)}
                      </ul>
                    ) : null}
                  </span>
                </label>
                {ticked && markRows.length > 0 ? (
                  <div className="mt-2 space-y-2 pl-8">
                    {markRows.map((student) => (
                      <div key={student.id} className="space-y-1">
                        {markRows.length > 1 || group ? <p className="text-dashboard-small font-medium text-dashboard-foreground">{lessonPersonName(student)}</p> : null}
                        <MarkChoice
                          label={`${topic.title}${group ? `, ${lessonPersonName(student)}` : ''}`}
                          value={draft.marks[markKey(id, student.id)]}
                          onChange={(mark) => setMark(id, student.id, mark)}
                        />
                      </div>
                    ))}
                  </div>
                ) : null}
              </li>
            )
          })}
          {untickedKaviPicks.map((pick, idx) => (
            <li
              key={`kavi-pick-${pick.topic_id ?? idx}-${pick.label}`}
              className="rounded-dashboard-control border border-dashboard-primary/30 bg-dashboard-primary/5 p-3"
            >
              <label className="flex min-h-11 cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-1 size-5 shrink-0 accent-[var(--dashboard-primary)]"
                  checked={false}
                  onChange={() => acceptKaviPick(pick)}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-dashboard-foreground">{pick.label}</span>
                    <Badge tone="info">Kavi&apos;s pick</Badge>
                  </span>
                  {pick.evidence ? (
                    <span className="mt-0.5 block text-dashboard-small text-dashboard-muted">
                      {pick.evidence}
                    </span>
                  ) : null}
                </span>
              </label>
            </li>
          ))}
          {draft.extra.map((line, index) => (
            <li key={`${line}-${index}`} className="flex min-h-11 items-center justify-between gap-3 rounded-dashboard-control border border-dashboard-outline px-3">
              <span className="min-w-0 break-words">{line}</span>
              <button type="button" className={quiet} aria-label={`Remove ${line}`} onClick={() => onDraft((current) => ({ ...current, extra: current.extra.filter((_, at) => at !== index) }))}>Remove</button>
            </li>
          ))}
        </ul>
        <button type="button" className={quiet} onClick={() => setAdding(true)}><Plus aria-hidden="true" className="size-4" />Add something else we covered</button>
      </Section>

      <Section id="summary-went-well" title="What went well" invalid={Boolean(problem && !problem.comment && !draft.workOn.trim())} kaviDrafted={kaviWentWellDrafted}>
        {group && draft.perStudent && activeId ? (
          <TextBox id={`went-well-${activeId}`} label={`What went well for ${lessonPersonName(included.find((student) => student.id === activeId) as SummaryStudent)}`} value={note(activeId).went_well} onChange={(value) => setNote(activeId, { went_well: value })} placeholder={WENT_WELL_PLACEHOLDER} />
        ) : (
          <TextBox id="went-well" label="What went well" value={draft.wentWell} onChange={(value) => onDraft((current) => ({ ...current, wentWell: value }))} placeholder={WENT_WELL_PLACEHOLDER} />
        )}
        {kaviWentWellSuggestion ? (
          <div className="space-y-2 rounded-dashboard-control border border-dashboard-primary/30 bg-dashboard-primary/5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-dashboard-small font-medium text-dashboard-foreground">Kavi suggests</span>
              <Button type="button" variant="outline" onClick={kaviWentWellSuggestion.onUse}>Use this</Button>
            </div>
            <p className="whitespace-pre-line text-dashboard-small text-dashboard-foreground">{kaviWentWellSuggestion.text}</p>
          </div>
        ) : null}
      </Section>

      <Section id="summary-work-on" title="What to work on" invalid={Boolean(problem && !problem.comment && !draft.wentWell.trim())} kaviDrafted={kaviWorkOnDrafted}>
        {group && draft.perStudent && activeId ? (
          <TextBox id={`work-on-${activeId}`} label={`What to work on for ${lessonPersonName(included.find((student) => student.id === activeId) as SummaryStudent)}`} value={note(activeId).work_on} onChange={(value) => setNote(activeId, { work_on: value })} placeholder={WORK_ON_PLACEHOLDER} />
        ) : (
          <TextBox id="work-on" label="What to work on" value={draft.workOn} onChange={(value) => onDraft((current) => ({ ...current, workOn: value }))} placeholder={WORK_ON_PLACEHOLDER} />
        )}
        {kaviWorkOnSuggestion ? (
          <div className="space-y-2 rounded-dashboard-control border border-dashboard-primary/30 bg-dashboard-primary/5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-dashboard-small font-medium text-dashboard-foreground">Kavi suggests</span>
              <Button type="button" variant="outline" onClick={kaviWorkOnSuggestion.onUse}>Use this</Button>
            </div>
            <p className="whitespace-pre-line text-dashboard-small text-dashboard-foreground">{kaviWorkOnSuggestion.text}</p>
          </div>
        ) : null}
        <p className="text-dashboard-small text-dashboard-muted">Specific examples help most.</p>
        {group && !draft.perStudent ? (
          <>
            <button type="button" aria-expanded={differentWorkOn} className={quiet} onClick={() => setDifferentWorkOn((open) => !open)}>Different for each student</button>
            {differentWorkOn ? (
              <div className="space-y-3">
                {included.map((student) => (
                  <div key={student.id} className="space-y-1">
                    <label htmlFor={`work-on-${student.id}`} className="block text-dashboard-small font-medium text-dashboard-foreground">{lessonPersonName(student)}</label>
                    <textarea id={`work-on-${student.id}`} className={`${fieldControlClassName} min-h-24`} rows={3} maxLength={5000} value={note(student.id).work_on} placeholder="Leave empty to use the text above" onChange={(event) => setNote(student.id, { work_on: event.target.value })} />
                  </div>
                ))}
              </div>
            ) : null}
          </>
        ) : null}
      </Section>

      {SUMMARY_HOMEWORK_ENABLED && (homeworkSlot || kaviHomeworkSuggestion) ? (
        <Section id="summary-homework" title="Homework">
          {homeworkSlot}
          {kaviHomeworkSuggestion ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-dashboard-control border border-dashboard-primary/30 bg-dashboard-primary/5 p-3">
              <p className="text-dashboard-small text-dashboard-foreground">
                <span className="font-medium">Kavi suggests homework:</span> {kaviHomeworkSuggestion.title}
              </p>
              <Button type="button" variant="outline" onClick={kaviHomeworkSuggestion.onUse}>Use this</Button>
            </div>
          ) : null}
        </Section>
      ) : null}

      <Section id="summary-notes" title="Lesson notes">
        {notesOpen ? notes : <button type="button" className={quiet} onClick={() => setNotesOpen(true)}><Plus aria-hidden="true" className="size-4" />Add lesson notes</button>}
      </Section>

      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-end gap-2 border-t border-dashboard-outline bg-dashboard-surface px-4 py-3 md:hidden" data-testid="summary-bottom-bar">
        {actions}
      </div>

      <AddCoveredDialog
        open={adding}
        topics={addable}
        onClose={() => setAdding(false)}
        onTopic={(id) => setTopic(id, true)}
        onText={(text) => onDraft((current) => ({ ...current, extra: [...current.extra, text].slice(0, 20) }))}
      />
      <SummaryPreviewDialog
        open={previewing}
        onClose={() => setPreviewing(false)}
        view={viewFor(draft, data, previewStudentId, title, dateText)}
        onComplete={() => { setPreviewing(false); onComplete() }}
        complete={complete}
        offlineReason={offlineReason}
      />
    </div>
  )
}
