'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useActiveAccountId } from '@/lib/account-preference'
import { ApiRequestError } from '@/lib/api-request'
import { useDashboardSession } from '@/lib/dashboard-session'
import { fetchLesson, lessonQueryKeys, saveLessonNotes } from '@/lib/lessons-api'
import { closeLessonWithoutSummary, completeSummary, fetchSummary, saveSummary, summaryQueryKeys, type StaffSummary } from '@/lib/lesson-summary-api'
import { rememberCompletion } from '@/lib/lesson-summary-undo'
import type { FieldState } from '@/lib/offline/save-queue'
import { useOnline } from '@/lib/offline/use-online'
import { toast } from '@/lib/toast'
import { updateKaviDraftStatus } from '@/lib/kavi/api'
import type { LessonSummaryDraft } from '@/lib/kavi/types'
import { LessonNotes } from '../lesson-page-view'
import { SetHomeworkDialog } from '../../homework/set-homework-dialog'
import { CloseWithoutSummaryDialog } from './close-without-summary-dialog'
import { KaviSummaryCard } from './kavi-summary-card'
import { HomeworkSummarySlot, SummaryEditorView, type DraftUpdate, type EditorState } from './summary-editor-view'
import { draftFrom, inputFrom, sameDraft, summaryProblem, type Draft } from './summary-model'

const SAVE_DELAY_MS = 800

type ActiveKaviSummaryState = {
  draft: LessonSummaryDraft
  draftId: string
  feature: 'summary_from_recording' | 'summary_from_notes'
  wentWellDrafted: boolean
  workOnDrafted: boolean
  wentWellSuggestion: string | null
  workOnSuggestion: string | null
  homeworkDismissed: boolean
  editedAfterKavi: boolean
}

/** The editor at /dashboard/lessons/:id/summary. Autosaves as the tutor types (08 SM-01). */
export function SummaryEditorClient({ lessonId, delayMs = SAVE_DELAY_MS }: { lessonId: string; delayMs?: number }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const online = useOnline()
  const summaryKey = summaryQueryKeys.detail(accountId, lessonId)
  const lessonKey = lessonQueryKeys.detail(accountId, lessonId)
  const retry = (count: number, error: unknown) => !(error instanceof ApiRequestError && error.status >= 400 && error.status < 500) && count < 2

  const summaryQuery = useQuery({ queryKey: summaryKey, queryFn: () => fetchSummary(lessonId), enabled: session.isSuccess, retry, refetchOnWindowFocus: false })
  const lessonQuery = useQuery({ queryKey: lessonKey, queryFn: () => fetchLesson(lessonId), enabled: session.isSuccess, retry })

  const data = summaryQuery.data
  const lesson = lessonQuery.data
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saveState, setSaveState] = useState<FieldState>('idle')
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const [dirty, setDirty] = useState(false)
  const [completing, setCompleting] = useState(false)
  const [showProblem, setShowProblem] = useState(false)
  const [closing, setClosing] = useState(false)
  const [homeworkOpen, setHomeworkOpen] = useState(false)
  const [homeworkPrefill, setHomeworkPrefill] = useState<{ title: string; description: string } | null>(null)
  const [liveNotes, setLiveNotes] = useState('')
  const [notesOpenRequest, setNotesOpenRequest] = useState(0)
  const [kaviState, setKaviState] = useState<ActiveKaviSummaryState | null>(null)
  const latest = useRef<Draft | null>(null)
  const attempt = useRef(0)

  // The first draft comes from the server once; later refetches never overwrite what the tutor is typing.
  useEffect(() => {
    if (data && !latest.current) {
      const first = draftFrom(data)
      latest.current = first
      setDraft(first)
      setLiveNotes(data.notes.body)
    }
  }, [data])

  const flush = useCallback(async () => {
    const current = latest.current
    if (!current) return true
    const mine = ++attempt.current
    setSaveState('saving')
    try {
      const result = await saveSummary(lessonId, inputFrom(current))
      if (mine === attempt.current && latest.current && sameDraft(current, latest.current)) {
        setDirty(false)
        setSaveState('saved')
        setSavedAt(new Date())
      }
      if (result.status === 'complete' && result.proposals_added > 0) toast.info(`${result.proposals_added} new course plan ${result.proposals_added === 1 ? 'change' : 'changes'} to review.`)
      return true
    } catch {
      if (mine === attempt.current) setSaveState('couldnt-save')
      return false
    }
  }, [lessonId])

  useEffect(() => {
    if (!dirty || !online) return
    const timer = setTimeout(() => { void flush() }, delayMs)
    return () => clearTimeout(timer)
  }, [draft, dirty, online, delayMs, flush])

  const onDraft = (update: DraftUpdate) => {
    const current = latest.current
    if (!current) return
    const next = typeof update === 'function' ? update(current) : update
    latest.current = next
    setDraft(next)
    setDirty(true)
    setShowProblem(false)
    setKaviState((prev) => {
      if (!prev) return null
      const wentWellEdited = next.wentWell !== current.wentWell
      const workOnEdited = next.workOn !== current.workOn
      if (!wentWellEdited && !workOnEdited) {
        return { ...prev, editedAfterKavi: true }
      }
      return {
        ...prev,
        wentWellDrafted: wentWellEdited ? false : prev.wentWellDrafted,
        workOnDrafted: workOnEdited ? false : prev.workOnDrafted,
        editedAfterKavi: true,
      }
    })
  }

  const applyKaviDraft = (
    kaviDraft: LessonSummaryDraft,
    draftId: string,
    feature: 'summary_from_recording' | 'summary_from_notes',
  ) => {
    const current = latest.current
    if (!current) return

    const canFillWentWell = !current.wentWell.trim() && Boolean(kaviDraft.what_went_well.trim())
    const canFillWorkOn = !current.workOn.trim() && Boolean(kaviDraft.what_to_work_on.trim())

    const nextStudents = { ...current.students }
    for (const override of kaviDraft.student_work_on_overrides) {
      const existing = nextStudents[override.student_id] ?? {
        went_well: '',
        work_on: '',
        include_anyway: false,
      }
      if (!existing.work_on.trim() && override.what_to_work_on.trim()) {
        nextStudents[override.student_id] = {
          ...existing,
          work_on: override.what_to_work_on,
        }
      }
    }

    const nextDraft: Draft = {
      ...current,
      wentWell: canFillWentWell ? kaviDraft.what_went_well : current.wentWell,
      workOn: canFillWorkOn ? kaviDraft.what_to_work_on : current.workOn,
      students: nextStudents,
      kaviDraftUsed: true,
    }

    latest.current = nextDraft
    setDraft(nextDraft)
    setDirty(true)
    setShowProblem(false)
    setKaviState({
      draft: kaviDraft,
      draftId,
      feature,
      wentWellDrafted: canFillWentWell,
      workOnDrafted: canFillWorkOn,
      wentWellSuggestion: !canFillWentWell && kaviDraft.what_went_well.trim() ? kaviDraft.what_went_well : null,
      workOnSuggestion: !canFillWorkOn && kaviDraft.what_to_work_on.trim() ? kaviDraft.what_to_work_on : null,
      homeworkDismissed: false,
      editedAfterKavi: false,
    })
  }

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: summaryKey })
    void queryClient.invalidateQueries({ queryKey: lessonKey })
    void queryClient.invalidateQueries({ queryKey: lessonQueryKeys.all(accountId), predicate: (query) => query.queryKey[2] !== 'detail' && query.queryKey[2] !== 'options' && query.queryKey[2] !== 'summary' })
    void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] })
  }

  async function complete() {
    if (!draft || completing) return
    const problem = summaryProblem(draft)
    if (problem) {
      setShowProblem(true)
      document.querySelector('[data-invalid="true"]')?.scrollIntoView?.({ block: 'center' })
      return
    }
    setCompleting(true)
    try {
      if (!(await flush())) throw new Error("We couldn't save the summary first. Nothing was completed. Try again.")
      const result = await completeSummary(lessonId)
      if (kaviState?.draftId) {
        void updateKaviDraftStatus(
          kaviState.draftId,
          kaviState.editedAfterKavi ? 'partly_used' : 'used',
        ).catch(() => undefined)
      }
      invalidate()
      if (result.already) { router.push(`/dashboard/lessons/${lessonId}?tab=summary`); return }
      rememberCompletion({ lessonId, proposals: result.proposals_added })
      router.push(`/dashboard/lessons/${lessonId}?tab=summary${result.proposals_added > 0 ? '&review=1' : ''}`)
    } catch (error) {
      toast.info(error instanceof Error && error.message ? error.message : "We couldn't complete the summary. Nothing was changed. Try again.")
    } finally {
      setCompleting(false)
    }
  }

  async function close(input: { reason: string | null; note: string | null }) {
    await closeLessonWithoutSummary(lessonId, input)
    invalidate()
    setClosing(false)
    toast.success('Lesson closed.')
    router.push(`/dashboard/lessons/${lessonId}?tab=summary`)
  }

  const state: EditorState = session.isPending || summaryQuery.isPending || lessonQuery.isPending || (data && !draft)
    ? { kind: 'loading' }
    : summaryQuery.isError || lessonQuery.isError
      ? ([summaryQuery.error, lessonQuery.error].some((error) => error instanceof ApiRequestError && error.status === 404) ? { kind: 'notFound' } : { kind: 'error' })
      : { kind: 'ready', data: data as StaffSummary, lesson: lesson as NonNullable<typeof lesson> }

  // Offline with something unsaved reads as not saved, until the connection is back and the wait starts again.
  const shown: FieldState = dirty && !online ? 'couldnt-save' : saveState

  return (
    <>
      <SummaryEditorView
        state={state}
        draft={draft as Draft}
        onDraft={onDraft}
        saveState={shown}
        savedAt={savedAt}
        online={online}
        onRetrySave={() => void flush()}
        onRetry={() => { void summaryQuery.refetch(); void lessonQuery.refetch() }}
        problem={showProblem && draft ? summaryProblem(draft) : null}
        completing={completing}
        onComplete={() => void complete()}
        onNoSummary={() => setClosing(true)}
        notesOpenRequest={notesOpenRequest}
        kaviTopSlot={data && lesson ? (
          <KaviSummaryCard
            lessonId={lessonId}
            lessonNotes={liveNotes}
            hasShownDraft={Boolean(kaviState)}
            shownDraftId={kaviState?.draftId ?? null}
            shownDraftFeature={kaviState?.feature ?? null}
            onApplyDraft={applyKaviDraft}
            onDiscardDraft={() => setKaviState(null)}
            onOpenNotes={() => setNotesOpenRequest((c) => c + 1)}
            onFlushNotes={async () => {
              await saveLessonNotes(lessonId, liveNotes).catch(() => undefined)
            }}
          />
        ) : undefined}
        kaviCoveredPicks={kaviState?.draft.covered_topic_picks}
        kaviWentWellDrafted={Boolean(kaviState?.wentWellDrafted)}
        kaviWentWellSuggestion={kaviState?.wentWellSuggestion ? {
          text: kaviState.wentWellSuggestion,
          onUse: () => {
            onDraft((c) => ({ ...c, wentWell: kaviState.wentWellSuggestion! }))
            setKaviState((prev) => prev ? { ...prev, wentWellDrafted: true, wentWellSuggestion: null } : null)
          },
        } : null}
        kaviWorkOnDrafted={Boolean(kaviState?.workOnDrafted)}
        kaviWorkOnSuggestion={kaviState?.workOnSuggestion ? {
          text: kaviState.workOnSuggestion,
          onUse: () => {
            onDraft((c) => ({ ...c, workOn: kaviState.workOnSuggestion! }))
            setKaviState((prev) => prev ? { ...prev, workOnDrafted: true, workOnSuggestion: null } : null)
          },
        } : null}
        kaviHomeworkSuggestion={kaviState && !kaviState.homeworkDismissed && kaviState.draft.homework_suggestion ? {
          title: kaviState.draft.homework_suggestion.title,
          instructions: kaviState.draft.homework_suggestion.instructions,
          onUse: () => {
            setHomeworkPrefill({
              title: kaviState.draft.homework_suggestion!.title,
              description: kaviState.draft.homework_suggestion!.instructions,
            })
            setHomeworkOpen(true)
            setKaviState((prev) => prev ? { ...prev, homeworkDismissed: true } : null)
          },
        } : null}
        notes={
          <LessonNotes
            lessonId={lessonId}
            initial={data?.notes.body ?? ''}
            save={saveLessonNotes}
            onBodyChange={setLiveNotes}
          />
        }
        homeworkSlot={data ? (
          <HomeworkSummarySlot
            items={data.homework}
            onSet={() => {
              setHomeworkPrefill(null)
              setHomeworkOpen(true)
            }}
          />
        ) : undefined}
      />
      {homeworkOpen && lesson ? (
        <SetHomeworkDialog
          open
          onClose={() => { setHomeworkOpen(false); setHomeworkPrefill(null) }}
          onSuccess={() => { setHomeworkOpen(false); setHomeworkPrefill(null); invalidate() }}
          courseId={lesson.course?.id}
          courseName={lesson.course?.name}
          lessonId={lesson.id}
          lessonTitle={lesson.title}
          summaryDraftId={kaviState?.draftId}
          initialTitle={homeworkPrefill?.title}
          initialDescription={homeworkPrefill?.description}
          fromKaviSuggestion={Boolean(homeworkPrefill)}
        />
      ) : null}
      <CloseWithoutSummaryDialog open={closing} onClose={() => setClosing(false)} onConfirm={close} />
    </>
  )
}
