'use client'

import { useEffect, useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { OnlineOnlyButton } from '@/components/ui/online-only-button'
import { ApiRequestError } from '@/lib/api-request'
import { changeLessonsTutor, fetchLessons } from '@/lib/lessons-api'

const MAX_PAGES = 4

/** The ids of every lesson the tutor still has to teach on the course (the first 200). */
async function loadHandOffIds(courseId: string, tutorId: string, read: typeof fetchLessons) {
  const ids: string[] = []
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await read({ tab: 'upcoming', course_id: courseId, tutor_id: tutorId, page })
    ids.push(...result.rows.map((row) => row.id))
    if (page >= result.pageCount) break
  }
  return ids
}

/**
 * Take a tutor off a course that still has lessons for them (I6 in the 4b
 * summary): their lessons go to another tutor of the course first, then the
 * removal is tried again by the caller.
 */
export function HandOffLessonsDialog({ open, course, tutor, otherTutors, onClose, onMoved, read = fetchLessons, change = changeLessonsTutor }: {
  open: boolean
  course: { id: string; name: string }
  tutor: { id: string; first_name: string; last_name: string }
  otherTutors: Array<{ id: string; name: string }>
  onClose: () => void
  /** Called once the lessons have a new tutor. */
  onMoved: () => Promise<void>
  read?: typeof fetchLessons
  change?: typeof changeLessonsTutor
}) {
  const [tutorId, setTutorId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // What was read, kept with the course, tutor and try it belongs to, so a new try shows Loading without setting state in the effect.
  const key = `${course.id}:${tutor.id}:${attempt}`
  const [loaded, setLoaded] = useState<{ key: string; ids: string[] | null } | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    loadHandOffIds(course.id, tutor.id, read)
      .then((ids) => { if (!cancelled) setLoaded({ key, ids }) })
      .catch(() => { if (!cancelled) setLoaded({ key, ids: null }) })
    return () => { cancelled = true }
  }, [open, course.id, tutor.id, read, key])

  const state: { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; ids: string[] } = loaded?.key !== key
    ? { kind: 'loading' }
    : loaded.ids ? { kind: 'ready', ids: loaded.ids } : { kind: 'error' }

  if (!open) return null
  const name = tutor.first_name || 'This tutor'
  const count = state.kind === 'ready' ? state.ids.length : 0

  async function submit() {
    if (state.kind !== 'ready') return
    if (!tutorId) { setError('Choose a tutor.'); return }
    setPending(true)
    setFailure(null)
    try {
      if (state.ids.length > 0) await change(state.ids, tutorId)
      await onMoved()
      onClose()
    } catch (caught) {
      setFailure(caught instanceof ApiRequestError && caught.status >= 400 && caught.status < 500 ? caught.message : "We couldn't move the lessons. Nothing was changed. Try again.")
      setPending(false)
    }
  }

  return (
    <ModalDialog
      open
      onClose={onClose}
      busy={pending}
      size="sm"
      title={`Move ${name}'s lessons first`}
      subtitle={`${name} still has lessons to teach on ${course.name}.`}
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button><OnlineOnlyButton offlineReason="You're offline. You can move these lessons when you're back online." variant="primary" pending={pending} disabled={state.kind !== 'ready' || otherTutors.length === 0} onClick={() => void submit()}>Move lessons and remove</OnlineOnlyButton></>}
    >
      <div className="space-y-4">
        {failure ? <Alert role="alert">{failure}</Alert> : null}
        {state.kind === 'loading' ? <p role="status" className="text-dashboard-muted">Loading lessons…</p> : null}
        {state.kind === 'error' ? (
          <div className="space-y-2"><Alert>We couldn&apos;t load their lessons.</Alert><Button variant="outline" onClick={() => setAttempt((current) => current + 1)}>Try again</Button></div>
        ) : null}
        {state.kind === 'ready' ? (
          <>
            <p className="text-dashboard-foreground">{count === 1 ? '1 lesson goes' : `${count} lessons go`} to the tutor you choose. Their students keep the same time.</p>
            {otherTutors.length === 0 ? (
              <p className="text-dashboard-muted">No other tutor is on this course. Add one first.</p>
            ) : (
              <Field label="New tutor" error={error}>
                <select className={fieldControlClassName} value={tutorId} onChange={(event) => { setTutorId(event.target.value); setError(null) }}>
                  <option value="">Choose a tutor</option>
                  {otherTutors.map((other) => <option key={other.id} value={other.id}>{other.name}</option>)}
                </select>
              </Field>
            )}
          </>
        ) : null}
      </div>
    </ModalDialog>
  )
}
