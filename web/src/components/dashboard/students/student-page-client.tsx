'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiRequestError } from '@/lib/api-request'
import { useActiveAccountId } from '@/lib/account-preference'
import { updateKaviDraftStatus } from '@/lib/kavi/api'
import { useEnsureStudentKaviSuggestions, useKaviAvailability, useKaviSuggestions } from '@/lib/kavi/hooks'
import {
  applyKaviSuggestionCard,
  dismissKaviSuggestion,
  type KaviHomeworkPrefill,
} from '@/lib/kavi/suggestion-actions'
import { useOnline } from '@/lib/offline/use-online'
import { toast } from '@/lib/toast'
import { studentName } from '@/lib/student-format'
import {
  addNote, addToCourse, changeNote, deleteNote, fetchCourseOptions, fetchNotes, fetchStudent, removeFromCourse, removeStudent,
  resendInvite, setRecordingAccess, setRecordingConsent, type StudentDetail,
} from '@/lib/students-api'
import { SetHomeworkDialog } from '@/components/dashboard/homework/set-homework-dialog'
import { AskKaviCard } from './ask-kavi-card'
import { KaviStudentSuggestionsCard } from './kavi-student-suggestions-card'
import { AddToCourseDialog, EditStudentDialog, GoalDialog, StudentConfirmDialog, type StudentConfirmation } from './student-dialogs'
import { StudentNotesPanel } from './student-notes-panel'
import { StudentPageView, type StudentPageState } from './student-page-view'

const HOUR_MS = 60 * 60 * 1000

/** The student page at /dashboard/students/:id (STU-05 to STU-09). */
export function StudentPageClient({ studentId }: { studentId: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const online = useOnline()
  const key = ['students', accountId, 'detail', studentId] as const
  const student = useQuery({ queryKey: key, queryFn: () => fetchStudent(studentId), retry: (count, error) => !(error instanceof ApiRequestError && error.status === 404) && count < 2 })
  const notes = useQuery({ queryKey: [...key, 'notes'], queryFn: () => fetchNotes(studentId), enabled: student.isSuccess })
  const canManage = student.data?.can_manage === true
  const courses = useQuery({ queryKey: ['students', accountId, 'courses'], queryFn: fetchCourseOptions, enabled: canManage })
  const kaviAvailability = useKaviAvailability(student.isSuccess)
  const kaviSuggestionsEnabled = Boolean(kaviAvailability.data?.features.suggestion_cards)
  const kaviSuggestions = useKaviSuggestions({
    scope: 'student',
    studentId,
    enabled: student.isSuccess && kaviSuggestionsEnabled,
  })
  useEnsureStudentKaviSuggestions({ studentId, enabled: student.isSuccess && kaviSuggestionsEnabled, suggestions: kaviSuggestions })

  const [editing, setEditing] = useState<{ focusEmail: boolean } | null>(null)
  const [goalOpen, setGoalOpen] = useState(false)
  const [courseOpen, setCourseOpen] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const [confirmation, setConfirmation] = useState<StudentConfirmation | null>(null)
  const [pending, setPending] = useState(false)
  const [resentAt, setResentAt] = useState<string | null>(null)
  const [kaviHomeworkDraft, setKaviHomeworkDraft] = useState<KaviHomeworkPrefill | null>(null)

  const setStudent = (next: StudentDetail) => {
    queryClient.setQueryData(key, next)
    void queryClient.invalidateQueries({ queryKey: ['students', accountId], predicate: (query) => query.queryKey[2] !== 'detail' })
  }
  // A corrected email can move the student to a new row (new id). Open it in place of the old one.
  const followStudent = (next: StudentDetail) => {
    if (next.id === studentId) { setStudent(next); return }
    queryClient.setQueryData(['students', accountId, 'detail', next.id], next)
    void queryClient.invalidateQueries({ queryKey: ['students', accountId], predicate: (query) => query.queryKey[2] !== 'detail' })
    router.replace(`/dashboard/students/${next.id}`)
  }
  const refreshNotes = () => queryClient.invalidateQueries({ queryKey: [...key, 'notes'] })

  const state: StudentPageState = student.isPending
    ? { kind: 'loading' }
    : student.isError
      ? (student.error instanceof ApiRequestError && student.error.status === 404 ? { kind: 'notFound' } : { kind: 'error' })
      : { kind: 'ready', student: student.data, notes: notes.data ?? [] }

  async function confirm() {
    if (!confirmation || !student.data) return
    const person = student.data
    setPending(true)
    try {
      if (confirmation.kind === 'record' || confirmation.kind === 'withdraw') {
        setStudent(await setRecordingConsent(person.id, confirmation.kind === 'record'))
        toast.success(confirmation.kind === 'record' ? 'Consent recorded.' : 'Consent withdrawn.')
      } else if (confirmation.kind === 'remove') {
        await removeStudent(person.id)
        toast.success(`${studentName(person)} removed.`)
        void queryClient.invalidateQueries({ queryKey: ['students', accountId] })
        router.replace('/dashboard/students')
      } else {
        setStudent(await removeFromCourse(person.id, confirmation.course.id))
        toast.success(`${person.first_name || studentName(person)} removed from ${confirmation.course.name}.`)
      }
      setConfirmation(null)
    } catch (error) {
      toast.info(error instanceof Error ? error.message : "We couldn't do that. Try again.")
      setConfirmation(null)
    } finally {
      setPending(false)
    }
  }

  async function resend() {
    if (!student.data) return
    try {
      const sent = await resendInvite(student.data.id)
      setResentAt(new Date().toISOString())
      toast.success(`Invitation sent again to ${sent.email}.`)
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === 'RECENTLY_SENT') setResentAt(new Date().toISOString())
      toast.info(error instanceof Error ? error.message : "We couldn't send the invitation. Try again.")
    }
  }

  const blockedUntil = resentAt
    ? new Date(Date.parse(resentAt) + HOUR_MS).toISOString()
    : student.data?.invited_at ? new Date(Date.parse(student.data.invited_at) + HOUR_MS).toISOString() : null

  const first = student.data?.first_name || (student.data ? studentName(student.data) : 'this student')
  const primaryCourseId = student.data?.courses[0]?.id

  return (
    <>
      <StudentPageView
        state={state}
        resendBlockedUntil={blockedUntil}
        insightsSlot={
          student.data ? (
            <>
              <KaviStudentSuggestionsCard
                kaviEnabled={kaviSuggestionsEnabled}
                cards={kaviSuggestions.data?.cards ?? []}
                draftId={kaviSuggestions.data?.draft_id ?? null}
                fallbackCourseId={primaryCourseId}
                online={online}
                onUseCard={async (card) => {
                  await applyKaviSuggestionCard({
                    card,
                    draftId: kaviSuggestions.data?.draft_id ?? null,
                    accountId,
                    queryClient,
                    onOpenHomework: setKaviHomeworkDraft,
                  })
                }}
                onDismissCard={dismissKaviSuggestion}
              />
              <AskKaviCard
                studentId={studentId}
                studentFirstName={first}
                primaryCourseId={primaryCourseId}
                online={online}
                onUseSuggestion={async (card, draftId) => {
                  await applyKaviSuggestionCard({
                    card,
                    draftId,
                    accountId,
                    queryClient,
                    onOpenHomework: setKaviHomeworkDraft,
                  })
                }}
                onDismissSuggestion={dismissKaviSuggestion}
              />
            </>
          ) : null
        }
        actions={{
          onEdit: (focus) => setEditing({ focusEmail: focus === 'email' }),
          onEditGoal: () => setGoalOpen(true),
          onResend: () => void resend(),
          onRemove: () => setConfirmation({ kind: 'remove' }),
          onRecordConsent: () => setConfirmation({ kind: 'record' }),
          onWithdrawConsent: () => setConfirmation({ kind: 'withdraw' }),
          onToggleWatch: () => {
            const current = student.data
            if (!current) return
            void setRecordingAccess(current.id, !current.recording.can_watch).then(setStudent).catch((error: unknown) => toast.info(error instanceof Error ? error.message : "We couldn't save this. Try again."))
          },
          onOpenNotes: () => setNotesOpen(true),
          onAddCourse: () => setCourseOpen(true),
          onRemoveCourse: (course) => setConfirmation({ kind: 'removeCourse', course }),
          onRetry: () => void student.refetch(),
        }}
      />
      {student.data ? (
        <>
          <EditStudentDialog
            open={editing !== null}
            student={student.data}
            focusEmail={editing?.focusEmail}
            onClose={() => setEditing(null)}
            onSaved={(next, invited) => { followStudent(next); toast.success(invited ? `Saved. We emailed ${next.first_name || 'them'} an invite.` : 'Changes saved.') }}
          />
          <GoalDialog open={goalOpen} student={student.data} onClose={() => setGoalOpen(false)} onSaved={setStudent} />
          <AddToCourseDialog
            open={courseOpen}
            courses={courses.data ?? []}
            taken={student.data.courses.map((course) => course.id)}
            onClose={() => setCourseOpen(false)}
            onAdd={async (courseId) => { setStudent(await addToCourse(student.data.id, courseId)) }}
          />
          <StudentConfirmDialog confirmation={confirmation} student={student.data} pending={pending} onConfirm={() => void confirm()} onCancel={() => setConfirmation(null)} />
          <StudentNotesPanel
            open={notesOpen}
            onClose={() => setNotesOpen(false)}
            notes={notes.data ?? []}
            onAdd={async (body) => { await addNote(studentId, body); await refreshNotes() }}
            onEdit={async (note, body) => { await changeNote(studentId, note.id, { body }); await refreshNotes() }}
            onPin={async (note, pinned) => { await changeNote(studentId, note.id, { pinned }); await refreshNotes() }}
            onDelete={async (note) => { await deleteNote(studentId, note.id); await refreshNotes() }}
          />
          {kaviHomeworkDraft ? (
            <SetHomeworkDialog
              open
              courseId={kaviHomeworkDraft.courseId}
              initialTitle={kaviHomeworkDraft.title}
              initialDescription={kaviHomeworkDraft.instructions}
              fromKaviSuggestion
              onClose={() => setKaviHomeworkDraft(null)}
              onSuccess={() => {
                if (kaviHomeworkDraft.draftId) {
                  void updateKaviDraftStatus(kaviHomeworkDraft.draftId, 'used').catch(() => undefined)
                }
                setKaviHomeworkDraft(null)
                toast.success('Homework set.')
              }}
            />
          ) : null}
        </>
      ) : null}
    </>
  )
}
