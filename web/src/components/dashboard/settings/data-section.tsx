'use client'

import { useEffect, useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { Field, fieldControlClassName } from '@/components/ui/field'
import type { DeletionPreview, StudentChoice } from '@/lib/settings-api'
import { toast } from '@/lib/toast'
import { SettingRow, SettingsCard } from './setting-controls'

export type DataApi = {
  search: (q: string) => Promise<StudentChoice[]>
  preview: (id: string) => Promise<DeletionPreview>
  /** New NTF-115 request path. */
  requestExport?: (id: string) => Promise<void>
  /** Compatibility for preview/test callers that still provide the old name. */
  download?: (id: string) => Promise<void>
  remove: (id: string, confirmName: string) => Promise<void>
}

/** "12 notes · 3 homework" from the counts the API returns; empty counts are left out. */
export function deletionCounts(counts: Record<string, number>) {
  const labels: Array<[string, string, string]> = [['notes', 'note', 'notes'], ['courses', 'course', 'courses'], ['homework', 'homework', 'homework'], ['quizzes', 'quiz', 'quizzes']]
  return labels
    .filter(([key]) => (counts[key] ?? 0) > 0)
    .map(([key, one, many]) => `${counts[key]} ${counts[key] === 1 ? one : many}`)
}

function StudentPicker({ api, chosen, onChoose }: { api: DataApi; chosen: StudentChoice | null; onChoose: (student: StudentChoice | null) => void }) {
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<StudentChoice[]>([])
  const [failed, setFailed] = useState(false)
  const [searched, setSearched] = useState('')

  useEffect(() => {
    const typed = term.trim()
    if (chosen || typed.length < 2) return
    let current = true
    const timer = setTimeout(() => {
      api.search(typed).then((found) => { if (current) { setResults(found); setFailed(false); setSearched(typed) } }).catch(() => { if (current) setFailed(true) })
    }, 250)
    return () => { current = false; clearTimeout(timer) }
  }, [term, chosen, api])

  if (chosen) {
    return (
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium">{chosen.name}</span>
        <Button variant="quiet" onClick={() => { onChoose(null); setTerm(''); setResults([]) }}>Change</Button>
      </div>
    )
  }
  const showEmpty = term.trim().length >= 2 && searched === term.trim() && results.length === 0 && !failed
  return (
    <div className="w-full sm:w-72">
      <input type="search" aria-label="Student" placeholder="Search by name or email" className={fieldControlClassName} value={term} autoComplete="off" onChange={(event) => setTerm(event.target.value)} />
      {failed ? <p role="alert" className="mt-1 text-dashboard-small text-dashboard-danger">We couldn&apos;t search students. Try again.</p> : null}
      {results.length > 0 && term.trim().length >= 2 ? (
        <ul aria-label="Matching students" className="mt-1 divide-y divide-dashboard-outline rounded-dashboard-control border border-dashboard-outline">
          {results.map((student) => (
            <li key={student.id}>
              <button type="button" onClick={() => onChoose(student)} className="block min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-dashboard-surface-hover">
                {student.name}{student.email ? <span className="block text-dashboard-small text-dashboard-muted">{student.email}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {showEmpty ? <p className="mt-1 text-dashboard-small text-dashboard-muted">No students match &quot;{term.trim()}&quot;.</p> : null}
    </div>
  )
}

/** The dialog follows 06 STU-11: what is deleted, what stays, export first, then type the name. */
export function DeleteStudentDataDialog({ open, student, api, onClose, onDeleted, initialTyped = '', initialFailure }: {
  open: boolean
  student: StudentChoice
  api: DataApi
  onClose: () => void
  onDeleted: (name: string) => void
  /** Preview only: start with the name already typed. */
  initialTyped?: string
  initialFailure?: string
}) {
  const [preview, setPreview] = useState<DeletionPreview | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [typed, setTyped] = useState(initialTyped)
  const [pending, setPending] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [failure, setFailure] = useState<string | null>(initialFailure ?? null)

  useEffect(() => {
    if (!open) return
    let current = true
    setPreview(null)
    setLoadFailed(false)
    setFailure(initialFailure ?? null)
    setTyped(initialTyped)
    api.preview(student.id).then((found) => { if (current) setPreview(found) }).catch(() => { if (current) setLoadFailed(true) })
    return () => { current = false }
  }, [open, student.id, api, reloadKey, initialFailure, initialTyped])

  const first = student.name.split(' ')[0] || student.name
  const matches = typed.trim().toLowerCase() === student.name.trim().toLowerCase()
  const counts = preview ? deletionCounts(preview.counts) : []

  async function remove() {
    setPending(true)
    setFailure(null)
    try {
      await api.remove(student.id, typed.trim())
      onDeleted(student.name)
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "We couldn't delete the data. Nothing was deleted. Try again.")
    } finally {
      setPending(false)
    }
  }

  async function exportFirst() {
    setExporting(true)
    setFailure(null)
    try {
      const request = api.requestExport || api.download
      if (!request) throw new Error("We couldn't request the export. Try again.")
      await request(student.id)
      toast.success("Export requested. We'll email you a link when it's ready.")
    } catch (error) { setFailure(error instanceof Error ? error.message : "We couldn't request the export. Try again.") } finally { setExporting(false) }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      busy={pending}
      size="lg"
      title={`Delete ${first}'s data`}
      subtitle="This can't be undone."
      footer={<><Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button><Button variant="danger" pending={pending} disabled={!matches || !preview} onClick={() => void remove()}>Delete data</Button></>}
    >
      <div className="space-y-4 text-sm">
        {failure ? <Alert>{failure}</Alert> : null}
        {loadFailed ? (
          <Alert>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>We couldn&apos;t load what would be deleted.</span>
              <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="font-medium underline underline-offset-2">
                Try again
              </button>
            </div>
          </Alert>
        ) : null}
        <section aria-labelledby="deleted-heading">
          <h3 id="deleted-heading" className="font-medium">Deleted straight away</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-dashboard-muted">
            <li>{first} is removed from your students, and everything your account holds about them is deleted: notes, courses, homework and quiz answers, notifications and push subscriptions.</li>
            <li>{first}&apos;s name, contact details and sign-in are deleted as well once nothing else in Kanvise depends on them.</li>
          </ul>
          {counts.length ? <p className="mt-2 font-medium">{counts.join(' · ')}</p> : preview ? <p className="mt-2 text-dashboard-muted">No notes, courses, homework or quizzes found.</p> : null}
        </section>
        <section aria-labelledby="kept-heading">
          <h3 id="kept-heading" className="font-medium">What stays</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-dashboard-muted">
            <li>Recordings of lessons stay for the other students. {first}&apos;s name is removed from them, but their voice and video stay in the recording until it expires.</li>
            <li>One-to-one lesson recordings, transcripts, summaries and uploaded files are not deleted by this yet. They stay until they expire or are removed separately.</li>
            <li>Anonymous counts, such as lessons held and attendance totals, for the account&apos;s own numbers.</li>
            <li>A short log line that the data was deleted, by whom and when, with no student details.</li>
          </ul>
        </section>
        <Button variant="outline" pending={exporting} onClick={() => void exportFirst()}>Request {first}&apos;s export first</Button>
        <Field label={`Type ${student.name} to confirm`}>
          <input className={fieldControlClassName} value={typed} autoComplete="off" onChange={(event) => setTyped(event.target.value)} />
        </Field>
      </div>
    </ModalDialog>
  )
}

/** CFG-D: Data and privacy. Export everything and Close account come later, so they are not shown. */
export function DataSection({ api, onDeleted, highlight }: { api: DataApi; onDeleted?: (name: string) => void; highlight?: string | null }) {
  const [exportStudent, setExportStudent] = useState<StudentChoice | null>(null)
  const [deleteStudent, setDeleteStudent] = useState<StudentChoice | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  async function requestExport() {
    if (!exportStudent) return
    setExporting(true)
    setExportError(null)
    try {
      const request = api.requestExport || api.download
      if (!request) throw new Error("We couldn't request the export. Try again.")
      await request(exportStudent.id)
      toast.success("Export requested. We'll email you a link when it's ready.")
    } catch (error) { setExportError(error instanceof Error ? error.message : "We couldn't request the export. Try again.") } finally { setExporting(false) }
  }

  return (
    <div className="space-y-6">
      <SettingsCard id="export" title="Export" details="Download the records Kanvise holds about a student.">
        <SettingRow id="export-student" title="Export a student's data" line="We'll email you a link when the export is ready." highlight={highlight === 'export-student'}>
          <StudentPicker api={api} chosen={exportStudent} onChoose={setExportStudent} />
          <Button variant="outline" pending={exporting} disabled={!exportStudent} onClick={() => void requestExport()}>Request export</Button>
          {exportError ? <p role="alert" className="basis-full text-dashboard-small text-dashboard-danger">{exportError}</p> : null}
        </SettingRow>
      </SettingsCard>
      <SettingsCard id="delete" title="Delete a student's data" details="For a privacy request. Deleting is permanent, so you confirm by typing the student's name.">
        <SettingRow id="delete-student" title="Delete a student's data" line="Pick a student to see what is deleted and what stays." highlight={highlight === 'delete-student'}>
          <StudentPicker api={api} chosen={deleteStudent} onChoose={setDeleteStudent} />
          <Button variant="danger" disabled={!deleteStudent} onClick={() => setDeleting(true)}>Delete data…</Button>
        </SettingRow>
      </SettingsCard>
      {deleteStudent ? (
        <DeleteStudentDataDialog
          open={deleting}
          student={deleteStudent}
          api={api}
          onClose={() => setDeleting(false)}
          onDeleted={(name) => { setDeleting(false); setDeleteStudent(null); onDeleted?.(name) }}
        />
      ) : null}
    </div>
  )
}
