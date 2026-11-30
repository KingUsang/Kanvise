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
import { LessonNotes } from '../lesson-page-view'
import { SetHomeworkDialog } from '../../homework/set-homework-dialog'
import { CloseWithoutSummaryDialog } from './close-without-summary-dialog'
import { HomeworkSummarySlot, SummaryEditorView, type DraftUpdate, type EditorState } from './summary-editor-view'
import { draftFrom, inputFrom, sameDraft, summaryProblem, type Draft } from './summary-model'

const SAVE_DELAY_MS = 800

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
  const latest = useRef<Draft | null>(null)
  const attempt = useRef(0)

  // The first draft comes from the server once; later refetches never overwrite what the tutor is typing.
  useEffect(() => {
    if (data && !latest.current) {
      const first = draftFrom(data)
      latest.current = first
      setDraft(first)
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
        notes={<LessonNotes lessonId={lessonId} initial={data?.notes.body ?? ''} save={saveLessonNotes} />}
        homeworkSlot={data ? <HomeworkSummarySlot items={data.homework} onSet={() => setHomeworkOpen(true)} /> : undefined}
      />
      {homeworkOpen && lesson ? <SetHomeworkDialog open onClose={() => setHomeworkOpen(false)} onSuccess={() => { setHomeworkOpen(false); invalidate() }} courseId={lesson.course?.id} courseName={lesson.course?.name} lessonId={lesson.id} lessonTitle={lesson.title} /> : null}
      <CloseWithoutSummaryDialog open={closing} onClose={() => setClosing(false)} onConfirm={close} />
    </>
  )
}
