'use client'

import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { fieldControlClassName } from '@/components/ui/field'
import { KaviDraftFooter } from '@/components/kavi/kavi-draft-footer'
import { KaviStreamBanner } from '@/components/kavi/kavi-stream-banner'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { setHomework, type SetHomeworkBody } from '@/lib/homework-api'
import { updateKaviDraftStatus } from '@/lib/kavi/api'
import { HomeworkFilesField, type HomeworkFile } from './homework-files-field'
import { useKaviAvailability, useKaviStream } from '@/lib/kavi/hooks'
import type { HomeworkSuggestionDraft } from '@/lib/kavi/types'
import { useQuery } from '@tanstack/react-query'
import { authenticatedApiFetch } from '@/lib/authenticated-fetch'
import { getApiUrl } from '@/config/api'
import { useActiveAccountId } from '@/lib/account-preference'

/*
 * HW-01 · Set homework dialog (10 HW-01). A side sheet when opened from Lesson tools (CR-03).
 * The dialog follows Bobbin's set-homework dialog shape.
 *
 * Draft with Kavi, suggested fill and the question mark icons are checkpoint C.
 */

type CourseOption = { id: string; name: string }

function useCourses() {
  const accountId = useActiveAccountId()
  return useQuery<CourseOption[]>({
    queryKey: ['homework-courses', accountId ?? null],
    queryFn: async () => {
      const response = await authenticatedApiFetch(`${getApiUrl()}/courses?kind=course&status=active&include_students=false`)
      if (!response.ok) return []
      const body = await response.json()
      return (body.data ?? []).map((c: any) => ({ id: c.id, name: c.name }))
    },
    staleTime: 60_000,
  })
}

type Props = {
  open: boolean
  onClose: () => void
  onSuccess: (id: string) => void
  /** Pre-fills and locks the course when opened from a course or lesson context. */
  courseId?: string
  courseName?: string
  /** Pre-fills the linked lesson when opened from a lesson context. */
  lessonId?: string
  lessonTitle?: string
  /** Sets the homework for these students only: from a lesson, the people in that lesson. */
  forStudentIds?: string[]
  /** Kavi's summary draft for that lesson, so the suggestion reads the summary being written (08 SM-02). */
  summaryDraftId?: string
  initialTitle?: string
  initialDescription?: string
  fromKaviSuggestion?: boolean
  /** Opens as a side sheet over the classroom when in Lesson tools (CR-03). */
  asSheet?: boolean
  /** A one-off lesson: no course to pick, the homework goes to the students in that lesson (lessonId). */
  oneOff?: boolean
}

export function SetHomeworkDialog({
  open,
  onClose,
  onSuccess,
  courseId,
  courseName,
  lessonId,
  lessonTitle,
  forStudentIds,
  summaryDraftId,
  initialTitle,
  initialDescription,
  fromKaviSuggestion = false,
  oneOff = false,
}: Props) {
  const courses = useCourses()
  const kaviAvailability = useKaviAvailability(open)
  const kaviStream = useKaviStream<HomeworkSuggestionDraft>('homework_suggestion')

  // Default deadline: tomorrow at 6:00 PM in local time (YYYY-MM-DDTHH:mm)
  function defaultDeadline() {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    d.setHours(18, 0, 0, 0)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  const [selectedCourse, setSelectedCourse] = useState(courseId ?? '')
  const [title, setTitle] = useState(initialTitle ?? '')
  const [deadline, setDeadline] = useState(() => defaultDeadline())
  const [description, setDescription] = useState(initialDescription ?? '')
  const [markingMode, setMarkingMode] = useState<'mark' | 'feedback'>('mark')
  const [maxMark, setMaxMark] = useState('10')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showKaviOrigin, setShowKaviOrigin] = useState(fromKaviSuggestion)
  const [kaviDraftId, setKaviDraftId] = useState<string | null>(null)
  const [editedAfterKavi, setEditedAfterKavi] = useState(false)
  const [files, setFiles] = useState<HomeworkFile[]>([])
  const [kaviBrief, setKaviBrief] = useState('')
  const [kaviTopicIds, setKaviTopicIds] = useState<string[]>([])
  // From a lesson Kavi works from that lesson; anywhere else, from the chosen course (10 HW-01).
  const kaviCourseId = lessonId ? null : (selectedCourse || courseId || null)
  const canSuggestHomework = Boolean(kaviAvailability.data?.features.homework_suggestion && (lessonId || kaviCourseId))
  const kaviInput = () => (lessonId
    ? { lesson_id: lessonId, ...(summaryDraftId ? { summary_draft_id: summaryDraftId } : {}) }
    : { course_id: kaviCourseId, ...(kaviBrief.trim() ? { brief: kaviBrief.trim() } : {}) })
  const [uploadingFiles, setUploadingFiles] = useState(false)

  useEffect(() => {
    if (open) {
      if (initialTitle !== undefined) setTitle(initialTitle)
      if (initialDescription !== undefined) setDescription(initialDescription)
      setDeadline(defaultDeadline())
      setShowKaviOrigin(fromKaviSuggestion)
      setKaviDraftId(null)
      setEditedAfterKavi(false)
      setFiles([])
      setKaviBrief('')
      setKaviTopicIds([])
      kaviStream.reset()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTitle, initialDescription, fromKaviSuggestion])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    if (!title.trim()) { setError('Add a title.'); return }
    if (!deadline) { setError('Choose a due date.'); return }
    if (new Date(deadline) < new Date()) { setError('The due date has already passed.'); return }
    const course = oneOff ? null : selectedCourse || courseId
    if (!oneOff && !course) { setError('Choose a course.'); return }

    const data: SetHomeworkBody = {
      course_id: course || null,
      title: title.trim(),
      deadline_at: new Date(deadline).toISOString(),
      description: description.trim() || null,
      marking_mode: markingMode,
      max_mark: markingMode === 'mark' ? Number(maxMark) || 10 : 10,
      lesson_id: lessonId ?? null,
      ...(forStudentIds?.length ? { for_student_ids: forStudentIds } : {}),
      resource_ids: files.map((file) => file.id),
      ...(kaviTopicIds.length ? { topic_ids: kaviTopicIds } : {}),
    }

    setBusy(true)
    try {
      const result = await setHomework(data)
      if (kaviDraftId) {
        void updateKaviDraftStatus(kaviDraftId, editedAfterKavi ? 'partly_used' : 'used').catch(() => undefined)
      }
      onSuccess(result.id)
    } catch (err) {
      const msg = (err as Error).message
      setError(
        msg === 'DEADLINE_PASSED' ? 'The due date has already passed.' :
        msg === 'STUDENT_NOT_ON_COURSE' ? (oneOff ? 'One or more students are not in this lesson.' : 'One or more students are not on this course.') :
        msg === 'RESOURCE_NOT_ALLOWED' ? "One of those files isn't in your library any more. Remove it and choose it again." :
        'We couldn\'t set the homework. Try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  const course = courses.data?.find((c) => c.id === (selectedCourse || courseId))

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Set homework"
      subtitle={oneOff
        ? `For the students in ${lessonTitle || courseName || 'this lesson'}. Only the lesson's tutor and your admins see what they hand in.`
        : course ? `For everyone on ${course.name}. Only the course's tutors and your admins see what they hand in.` : undefined}
      size="md"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" type="button" onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="set-homework-form" disabled={busy || uploadingFiles}>
            {busy ? 'Setting…' : 'Set homework'}
          </Button>
        </div>
      }
    >
      <form id="set-homework-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {showKaviOrigin ? (
          <div>
            <Badge tone="info">From Kavi&apos;s suggestion</Badge>
          </div>
        ) : null}

        {kaviDraftId ? (
          <KaviDraftFooter
            draftId={kaviDraftId}
            feature="homework_suggestion"
            compact
            onDiscard={() => {
              setKaviDraftId(null)
              setShowKaviOrigin(false)
              kaviStream.reset()
            }}
          />
        ) : null}

        {!courseId && !oneOff ? (
          <div className="space-y-1">
            <label htmlFor="hw-course" className="block text-dashboard-small font-medium text-dashboard-foreground">Course</label>
            <select
              id="hw-course"
              className={fieldControlClassName}
              value={selectedCourse}
              onChange={(e) => setSelectedCourse(e.target.value)}
              required
            >
              <option value="">Choose a course</option>
              {(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        ) : null}

        {canSuggestHomework && !showKaviOrigin ? (
          <div className="space-y-2 rounded-dashboard-panel border border-dashboard-outline p-3">
            {!lessonId ? (
              <div className="space-y-1">
                <label htmlFor="hw-kavi-brief" className="block text-dashboard-small font-medium text-dashboard-foreground">
                  What should it cover? <span className="font-normal text-dashboard-muted">(optional)</span>
                </label>
                <input
                  id="hw-kavi-brief"
                  type="text"
                  maxLength={300}
                  className={fieldControlClassName}
                  placeholder="e.g. more factorising practice, a bit harder"
                  value={kaviBrief}
                  onChange={(e) => setKaviBrief(e.target.value)}
                />
                <p className="text-dashboard-secondary text-dashboard-muted">Kavi also uses this course&apos;s last lesson summary and its Next and Needs work topics.</p>
              </div>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={kaviStream.phase === 'preparing' || kaviStream.phase === 'retrying'}
                onClick={() => {
                  void kaviStream.start(
                    kaviInput(),
                    {
                      onDone: (draft, draftId) => {
                        setTitle(draft.title)
                        setDescription(draft.instructions)
                        setKaviTopicIds(draft.topic_ids ?? [])
                        setKaviDraftId(draftId)
                        setEditedAfterKavi(false)
                        setShowKaviOrigin(true)
                      },
                    },
                  )
                }}
                className="gap-2"
              >
                <KaviMark />
                Draft with Kavi
              </Button>
            </div>
            <KaviStreamBanner
              phase={kaviStream.phase}
              preparingLabel="Kavi is suggesting homework…"
              errorMessage={kaviStream.errorMessage}
              retryable={kaviStream.retryable}
              onStop={() => void kaviStream.stop()}
              onRetry={() => {
                void kaviStream.start(
                  kaviInput(),
                  {
                    onDone: (draft, draftId) => {
                      setTitle(draft.title)
                      setDescription(draft.instructions)
                      setKaviTopicIds(draft.topic_ids ?? [])
                      setKaviDraftId(draftId)
                      setEditedAfterKavi(false)
                      setShowKaviOrigin(true)
                    },
                  },
                )
              }}
            />
          </div>
        ) : null}

        <div className="space-y-1">
          <label htmlFor="hw-title" className="block text-dashboard-small font-medium text-dashboard-foreground">Title</label>
          <input
            id="hw-title"
            type="text"
            className={fieldControlClassName}
            placeholder="e.g. Simultaneous equations worksheet"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              setShowKaviOrigin(false)
              if (kaviDraftId) setEditedAfterKavi(true)
            }}
            maxLength={120}
            required
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="hw-deadline" className="block text-dashboard-small font-medium text-dashboard-foreground">Due</label>
          <input
            id="hw-deadline"
            type="datetime-local"
            className={fieldControlClassName}
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            required
          />
          <p className="text-dashboard-secondary text-dashboard-muted">Shown in each student's timezone.</p>
        </div>

        <div className="space-y-1">
          <label htmlFor="hw-description" className="block text-dashboard-small font-medium text-dashboard-foreground">Instructions <span className="font-normal text-dashboard-muted">(optional)</span></label>
          <textarea
            id="hw-description"
            className={`${fieldControlClassName} min-h-24`}
            rows={4}
            maxLength={10_000}
            placeholder="What to do, and what to hand in"
            value={description}
            onChange={(e) => {
              setDescription(e.target.value)
              setShowKaviOrigin(false)
              if (kaviDraftId) setEditedAfterKavi(true)
            }}
          />
        </div>

        <HomeworkFilesField files={files} onChange={setFiles} disabled={busy} onBusyChange={setUploadingFiles} />

        {lessonId ? (
          <p className="text-dashboard-small text-dashboard-muted">Set after: {lessonTitle ?? 'this lesson'}</p>
        ) : null}

        {/* More options collapsed: marking */}
        <details className="space-y-3">
          <summary className="cursor-pointer text-dashboard-small font-medium text-dashboard-primary hover:underline">
            More options
          </summary>
          <div className="mt-3 space-y-3 rounded-dashboard-panel border border-dashboard-outline p-3">
            <div className="space-y-1">
              <span className="block text-dashboard-small font-medium text-dashboard-foreground">Marking</span>
              <label className="flex items-center gap-2">
                <input type="radio" name="marking-mode" value="mark" checked={markingMode === 'mark'} onChange={() => setMarkingMode('mark')} />
                <span className="text-dashboard-small">Mark out of</span>
                <input
                  type="number"
                  className="w-16 rounded border border-dashboard-outline px-2 py-1 text-dashboard-small"
                  min="1"
                  max="1000"
                  value={maxMark}
                  onChange={(e) => setMaxMark(e.target.value)}
                  disabled={markingMode !== 'mark'}
                />
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="marking-mode" value="feedback" checked={markingMode === 'feedback'} onChange={() => setMarkingMode('feedback')} />
                <span className="text-dashboard-small">Feedback only, no mark</span>
              </label>
            </div>
          </div>
        </details>

        {error ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{error}</p> : null}

        <p className="text-dashboard-secondary text-dashboard-muted">Students get a notification in their app.</p>
      </form>
    </ModalDialog>
  )
}
