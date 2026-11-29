'use client'

import { useId, useRef, useState, type DragEvent } from 'react'
import { Check, Loader2, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AlertDialog, ModalDialog } from '@/components/ui/dialog'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { Alert } from '@/components/ui/alert'
import { OnlineOnlyButton } from '@/components/ui/online-only-button'
import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import { ErrorState } from '@/components/dashboard/async-states'
import { toast } from '@/lib/toast'
import {
  ACCEPT_ATTRIBUTE, fileProblem, formatBytes, UPLOAD_FAILED, type LibraryUsage, type UnsharedFile, type UploadInput,
} from '@/lib/resources-api'
import type { CourseOptionLite } from './resource-parts'

/** The sentence under the course pickers (15 RS-04). */
export const STUDENTS_CAN_OPEN = 'Students on this course can open and download these.'

const OFFLINE_UPLOAD = "You're offline. You can upload files when you're back online."
const OFFLINE_SAVE = "You're offline. You can do this when you're back online."

type Row = {
  id: number
  file: File
  title: string
  problem: string | null
  status: 'ready' | 'uploading' | 'done' | 'failed'
  progress: number | null
  error: string | null
  renaming: boolean
  /** Saved, but sharing it with the chosen course did not work. */
  notShared?: boolean
}

/** RS-02. A drop area and a button path, a row per file, progress per row, and a tick when it is in. */
export function UploadDialog(props: UploadDialogProps) {
  return props.open ? <UploadDialogBody {...props} /> : null
}

type UploadDialogProps = {
  open: boolean
  onClose: () => void
  folders: Array<{ id: string; name: string }>
  /** Agency admins only: the Share with the team tick (ticked to start with). */
  canShareWithTeam: boolean
  /** Opened from a course's Resources tab: that course, filled in and locked. */
  lockedCourse?: { id: string; name: string } | null
  courses?: CourseOptionLite[]
  usage?: LibraryUsage
  defaultFolderId?: string | null
  onUpload: (input: UploadInput, onProgress: (progress: number | null) => void) => Promise<unknown>
  /** Called once the batch ends. `unshared` lists saved files that could not be shared with the chosen course. */
  onUploaded: (count: number, unshared: UnsharedFile[]) => void
  /** Design preview and tests: rows to start with. */
  initialFiles?: File[]
}

let nextRowId = 1

function savedFileId(result: unknown) {
  const id = (result as { id?: unknown } | null | undefined)?.id
  return typeof id === 'string' ? id : null
}

function UploadDialogBody({
  onClose, folders, canShareWithTeam, lockedCourse, courses = [], usage, defaultFolderId = null, onUpload, onUploaded, initialFiles = [],
}: UploadDialogProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const toRow = (file: File): Row => ({ id: nextRowId++, file, title: file.name.replace(/\.[^.]+$/, ''), problem: fileProblem(file), status: 'ready', progress: null, error: null, renaming: false })
  const [rows, setRows] = useState<Row[]>(() => initialFiles.map(toRow))
  const [folderId, setFolderId] = useState<string>(defaultFolderId ?? '')
  const [teamShared, setTeamShared] = useState(true)
  const [courseId, setCourseId] = useState<string>(lockedCourse?.id ?? '')
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const dropId = useId()

  const patch = (id: number, change: Partial<Row>) => setRows((current) => current.map((row) => (row.id === id ? { ...row, ...change } : row)))
  const add = (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return
    setRows((current) => [...current, ...Array.from(files).map(toRow)])
  }
  const sendable = rows.filter((row) => !row.problem && (row.status === 'ready' || row.status === 'failed'))
  const full = Boolean(usage?.full)

  async function start() {
    setBusy(true)
    let done = 0
    const unshared: UnsharedFile[] = []
    for (const row of sendable) {
      patch(row.id, { status: 'uploading', progress: 0, error: null })
      try {
        const result = await onUpload(
          { file: row.file, title: row.title, folderId: folderId || null, teamShared: canShareWithTeam && teamShared, courseIds: courseId ? [courseId] : [] },
          (progress) => patch(row.id, { progress }),
        )
        const savedId = savedFileId(result)
        const notShared = Boolean(courseId && savedId && (result as { attachFailed?: boolean }).attachFailed)
        patch(row.id, { status: 'done', progress: 100, notShared })
        if (notShared && savedId) unshared.push({ id: savedId, title: row.title, courseId, courseName: lockedCourse?.name ?? courses.find((course) => course.id === courseId)?.name ?? 'the course' })
        done += 1
      } catch (error) {
        const message = error instanceof Error && error.message && error.message !== UPLOAD_FAILED ? error.message : UPLOAD_FAILED
        patch(row.id, { status: 'failed', error: message })
      }
    }
    setBusy(false)
    if (done > 0) {
      onUploaded(done, unshared)
      toast.success(done === 1 ? '1 file uploaded.' : `${done} files uploaded.`)
    }
  }

  const finished = rows.length > 0 && rows.every((row) => row.status === 'done' || row.problem)
  const count = sendable.length

  return (
    <ModalDialog
      open
      onClose={onClose}
      busy={busy}
      title="Upload files"
      subtitle="Add worksheets, past papers and images to your library."
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>{finished ? 'Close' : 'Cancel'}</Button>
          <OnlineOnlyButton
            variant="primary"
            offlineReason={OFFLINE_UPLOAD}
            disabledReason={full ? "Your account's storage is full." : undefined}
            disabled={count === 0 || busy}
            pending={busy}
            pendingLabel="Uploading…"
            onClick={() => void start()}
          >
            {count === 1 ? 'Upload 1 file' : count > 1 ? `Upload ${count} files` : 'Upload files'}
          </OnlineOnlyButton>
        </>
      )}
    >
      <div className="space-y-4">
        {full ? <Alert tone="danger">Your account&apos;s storage is full. Delete files you no longer need to upload more.</Alert> : null}
        {usage && usage.uploads_today >= usage.uploads_per_day ? <Alert tone="warning">You&apos;ve uploaded a lot today. Try again tomorrow.</Alert> : null}

        <input ref={inputRef} id={dropId} aria-label="Choose files" type="file" multiple accept={ACCEPT_ATTRIBUTE} className="sr-only" tabIndex={-1} onChange={(event) => { add(event.target.files); event.target.value = '' }} />
        {rows.length === 0 ? (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(event: DragEvent) => { event.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event: DragEvent) => { event.preventDefault(); setDragging(false); add(event.dataTransfer.files) }}
            className={`flex min-h-[132px] w-full flex-col items-center justify-center gap-1 rounded-dashboard-panel border-2 border-dashed px-4 py-6 text-center focus-visible:outline-2 focus-visible:outline-dashboard-focus ${dragging ? 'border-dashboard-primary bg-dashboard-primary/5' : 'border-dashboard-outline'}`}
          >
            <span className="font-semibold text-dashboard-foreground">Click to choose files or drag them here</span>
            <span className="text-dashboard-small text-dashboard-muted">PNG, JPG, PDF, Word or PowerPoint · up to 20 MB each</span>
          </button>
        ) : (
          <div className="space-y-2">
            <ul className="space-y-2" aria-label="Files to upload">
              {rows.map((row) => (
                <li key={row.id} className="rounded-dashboard-control border border-dashboard-outline p-3">
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      {row.renaming ? (
                        <input
                          aria-label={`Name for ${row.file.name}`}
                          autoFocus
                          value={row.title}
                          maxLength={200}
                          onChange={(event) => patch(row.id, { title: event.target.value })}
                          onBlur={() => patch(row.id, { renaming: false, title: row.title.trim() || row.file.name.replace(/\.[^.]+$/, '') })}
                          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); patch(row.id, { renaming: false }) } }}
                          className={fieldControlClassName}
                        />
                      ) : (
                        <>
                          <p className="truncate font-semibold text-dashboard-foreground">{row.title}</p>
                          <p className="text-dashboard-small text-dashboard-muted">{formatBytes(row.file.size)}</p>
                        </>
                      )}
                    </div>
                    {row.status === 'done' ? <Check aria-label="Uploaded" className="size-5 text-dashboard-success" /> : null}
                    {row.status === 'uploading' ? <Loader2 aria-hidden="true" className="size-5 animate-spin text-dashboard-muted motion-reduce:animate-none" /> : null}
                    {row.status !== 'done' && row.status !== 'uploading' ? (
                      <>
                        {!row.problem ? (
                          <button type="button" onClick={() => patch(row.id, { renaming: true })} aria-label={`Rename ${row.title}`} className="inline-flex min-h-11 items-center px-2 text-dashboard-small font-semibold text-dashboard-primary">Rename</button>
                        ) : null}
                        <button type="button" onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))} aria-label={`Remove ${row.title}`} className="inline-flex min-h-11 min-w-11 items-center justify-center text-dashboard-muted hover:text-dashboard-foreground">
                          <X aria-hidden="true" className="size-4" />
                        </button>
                      </>
                    ) : null}
                  </div>
                  {row.status === 'uploading' ? (
                    <div role="progressbar" aria-label={`Uploading ${row.title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={row.progress ?? undefined} className="mt-2 h-1.5 overflow-hidden rounded-full bg-dashboard-surface-subtle">
                      <div className="h-full bg-dashboard-primary transition-[width] motion-reduce:transition-none" style={{ width: `${row.progress ?? 30}%` }} />
                    </div>
                  ) : null}
                  {row.notShared ? <p role="status" className="mt-1 text-dashboard-small text-dashboard-foreground">Saved to your library, but it couldn&apos;t be shared with the course. Close this to share it again.</p> : null}
                  {row.problem ? <p role="alert" className="mt-1 text-dashboard-small text-dashboard-danger">{row.problem}</p> : null}
                  {row.status === 'failed' ? (
                    <p role="alert" className="mt-1 flex flex-wrap items-center gap-x-2 text-dashboard-small text-dashboard-danger">
                      <span>{row.error}</span>
                      <button type="button" onClick={() => void start()} disabled={busy} className="inline-flex min-h-11 items-center font-semibold text-dashboard-primary underline underline-offset-2">Try again</button>
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => inputRef.current?.click()} disabled={busy} className="inline-flex min-h-11 items-center gap-1.5 text-dashboard-small font-semibold text-dashboard-primary">
              <Plus aria-hidden="true" className="size-4" />Add more files
            </button>
          </div>
        )}

        <Field label="Add to folder">
          <select value={folderId} onChange={(event) => setFolderId(event.target.value)} className={fieldControlClassName} disabled={busy}>
            <option value="">No folder</option>
            {folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
          </select>
        </Field>

        {canShareWithTeam ? (
          <label className="flex min-h-11 items-start gap-3 text-dashboard-small text-dashboard-foreground">
            <input type="checkbox" checked={teamShared} onChange={(event) => setTeamShared(event.target.checked)} disabled={busy} className="mt-0.5 size-5 shrink-0" />
            <span><span className="block font-semibold">Share with the team</span><span className="text-dashboard-muted">Every tutor in your agency can see these files and use them in their lessons.</span></span>
          </label>
        ) : null}

        {lockedCourse ? (
          <Field label="Attach to a course" hint={STUDENTS_CAN_OPEN}>
            <input value={lockedCourse.name} readOnly className={`${fieldControlClassName} bg-dashboard-surface-subtle`} />
          </Field>
        ) : courses.length > 0 ? (
          <Field label="Attach to a course (optional)" hint={courseId ? STUDENTS_CAN_OPEN : undefined}>
            <select value={courseId} onChange={(event) => setCourseId(event.target.value)} className={fieldControlClassName} disabled={busy}>
              <option value="">Don&apos;t attach</option>
              {courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
            </select>
          </Field>
        ) : null}
      </div>
    </ModalDialog>
  )
}

/** RS-03 (and Rename folder). */
export function FolderDialog(props: Parameters<typeof FolderDialogBody>[0]) {
  return props.open ? <FolderDialogBody {...props} /> : null
}

function FolderDialogBody({ open, mode = 'create', initialName = '', initialTeamShared = false, canShareWithTeam, onClose, onSave }: {
  open: boolean
  mode?: 'create' | 'rename'
  initialName?: string
  initialTeamShared?: boolean
  canShareWithTeam: boolean
  onClose: () => void
  onSave: (input: { name: string; team_shared: boolean }) => Promise<void>
}) {
  const [name, setName] = useState(initialName)
  const [teamShared, setTeamShared] = useState(initialTeamShared)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const rename = mode === 'rename'
  async function save() {
    setBusy(true)
    setError(null)
    try {
      await onSave({ name: name.trim(), team_shared: teamShared })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "We couldn't save the folder. Try again.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <ModalDialog
      open
      onClose={onClose}
      busy={busy}
      size="sm"
      title={rename ? 'Rename folder' : 'New folder'}
      subtitle={rename ? 'Choose a new name for this folder.' : 'Folders keep your files together.'}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <OnlineOnlyButton variant="primary" offlineReason={OFFLINE_SAVE} disabled={!name.trim()} pending={busy} onClick={() => void save()}>{rename ? 'Save' : 'Create folder'}</OnlineOnlyButton>
        </>
      )}
    >
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); if (name.trim() && !busy) void save() }}>
        <Field label="Name" error={error}>
          <input autoFocus value={name} maxLength={100} placeholder="e.g. Algebra worksheets" onChange={(event) => setName(event.target.value)} className={fieldControlClassName} />
        </Field>
        {canShareWithTeam ? (
          <label className="flex min-h-11 items-start gap-3 text-dashboard-small text-dashboard-foreground">
            <input type="checkbox" checked={teamShared} onChange={(event) => setTeamShared(event.target.checked)} className="mt-0.5 size-5 shrink-0" />
            <span><span className="block font-semibold">Share with the team</span><span className="text-dashboard-muted">Every tutor in your agency can see this folder.</span></span>
          </label>
        ) : null}
      </form>
    </ModalDialog>
  )
}

/** Rename a file. */
export function RenameFileDialog(props: Parameters<typeof RenameFileDialogBody>[0]) {
  return props.open ? <RenameFileDialogBody {...props} /> : null
}

function RenameFileDialogBody({ open, title, onClose, onSave }: { open: boolean; title: string; onClose: () => void; onSave: (title: string) => Promise<void> }) {
  const [value, setValue] = useState(title)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    setError(null)
    try { await onSave(value.trim()) } catch (failure) { setError(failure instanceof Error ? failure.message : "We couldn't rename the file. Try again.") } finally { setBusy(false) }
  }
  return (
    <ModalDialog
      open onClose={onClose} busy={busy} size="sm" title="Rename file" subtitle="Students and tutors see this name."
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <OnlineOnlyButton variant="primary" offlineReason={OFFLINE_SAVE} disabled={!value.trim()} pending={busy} onClick={() => void save()}>Save</OnlineOnlyButton>
        </>
      )}
    >
      <form onSubmit={(event) => { event.preventDefault(); if (value.trim() && !busy) void save() }}>
        <Field label="Name" error={error}><input autoFocus value={value} maxLength={200} onChange={(event) => setValue(event.target.value)} className={fieldControlClassName} /></Field>
      </form>
    </ModalDialog>
  )
}

/** Move to folder. */
export function MoveDialog(props: Parameters<typeof MoveDialogBody>[0]) {
  return props.open ? <MoveDialogBody {...props} /> : null
}

function MoveDialogBody({ open, title, currentFolderId, folders, onClose, onSave }: {
  open: boolean
  title: string
  currentFolderId: string | null
  folders: Array<{ id: string; name: string }>
  onClose: () => void
  onSave: (folderId: string | null) => Promise<void>
}) {
  const [value, setValue] = useState(currentFolderId ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    setError(null)
    try { await onSave(value || null) } catch (failure) { setError(failure instanceof Error ? failure.message : "We couldn't move the file. Try again.") } finally { setBusy(false) }
  }
  return (
    <ModalDialog
      open onClose={onClose} busy={busy} size="sm" title="Move to folder" subtitle={title}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <OnlineOnlyButton variant="primary" offlineReason={OFFLINE_SAVE} pending={busy} disabled={(currentFolderId ?? '') === value} onClick={() => void save()}>Move</OnlineOnlyButton>
        </>
      )}
    >
      <Field label="Folder" error={error}>
        <select value={value} onChange={(event) => setValue(event.target.value)} className={fieldControlClassName}>
          <option value="">No folder</option>
          {folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
        </select>
      </Field>
    </ModalDialog>
  )
}

/** RS-04, from the library: the file's ⋯ › Attach to a course. Ticks are the courses it is attached to now. */
export function AttachToCourseDialog(props: Parameters<typeof AttachToCourseDialogBody>[0]) {
  return props.open ? <AttachToCourseDialogBody {...props} /> : null
}

function AttachToCourseDialogBody({ open, title, courses, state, attachedIds, onRetry, onClose, onSave }: {
  open: boolean
  title: string
  courses: CourseOptionLite[]
  state: 'loading' | 'error' | 'ready'
  attachedIds: string[]
  onRetry: () => void
  onClose: () => void
  onSave: (courseIds: string[]) => Promise<void>
}) {
  const [picked, setPicked] = useState<string[]>(attachedIds)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    setError(null)
    try { await onSave(picked) } catch (failure) { setError(failure instanceof Error ? failure.message : "We couldn't save this. Try again.") } finally { setBusy(false) }
  }
  const same = picked.length === attachedIds.length && picked.every((id) => attachedIds.includes(id))
  return (
    <ModalDialog
      open onClose={onClose} busy={busy} title="Attach to a course" subtitle={title}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <OnlineOnlyButton variant="primary" offlineReason={OFFLINE_SAVE} pending={busy} disabled={same || state !== 'ready'} onClick={() => void save()}>Save</OnlineOnlyButton>
        </>
      )}
    >
      {state === 'loading' ? <p role="status" className="text-dashboard-muted">Loading your courses…</p> : null}
      {state === 'error' ? <ErrorState size="card" message="We couldn't load your courses." onRetry={onRetry} /> : null}
      {state === 'ready' ? (
        courses.length === 0 ? <p className="text-dashboard-muted">You don&apos;t teach any courses yet.</p> : (
          <fieldset className="space-y-1">
            <legend className="sr-only">Courses</legend>
            <ul className="divide-y divide-dashboard-outline rounded-dashboard-control border border-dashboard-outline">
              {courses.map((course) => (
                <li key={course.id}>
                  <label className="flex min-h-11 items-center gap-3 px-3 py-2">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0"
                      checked={picked.includes(course.id)}
                      onChange={(event) => setPicked((current) => (event.target.checked ? [...current, course.id] : current.filter((id) => id !== course.id)))}
                    />
                    <CourseSwatch color={courseColorOf({ id: course.id, colour: course.colour })} size="sm" />
                    <span className="min-w-0 truncate font-semibold text-dashboard-foreground">{course.name}</span>
                  </label>
                </li>
              ))}
            </ul>
            <p className="pt-2 text-dashboard-small text-dashboard-muted">{STUDENTS_CAN_OPEN}</p>
          </fieldset>
        )
      ) : null}
      {error ? <p role="alert" className="mt-3 text-dashboard-small text-dashboard-danger">{error}</p> : null}
    </ModalDialog>
  )
}

export function courseCountText(count: number) {
  return count === 1 ? '1 course' : `${count} courses`
}

/** RS-06. Shared files say where they will disappear from. */
export function DeleteFileDialog({ open, title, courseCount, pending, error, onConfirm, onCancel }: {
  open: boolean
  title: string
  courseCount: number
  pending: boolean
  error?: string | null
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <AlertDialog
      open={open}
      title="Delete this file?"
      description={(
        <>
          <span className="block font-semibold text-dashboard-foreground">{title}</span>
          <span className="mt-1 block">
            {courseCount > 0
              ? `It will be removed from ${courseCount === 1 ? '1 course' : `${courseCount} courses`}. Students won't be able to open it any more. You can restore it from Recently deleted for 30 days.`
              : 'You can restore it from Recently deleted for 30 days.'}
          </span>
          {error ? <span role="alert" className="mt-2 block text-dashboard-danger">{error}</span> : null}
        </>
      )}
      confirmLabel="Delete"
      pending={pending}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
}

export function DeleteFolderDialog({ open, name, files, courses, pending, error, onConfirm, onCancel }: {
  open: boolean
  name: string
  files: number
  courses: number
  pending: boolean
  error?: string | null
  onConfirm: () => void
  onCancel: () => void
}) {
  const parts = [
    files > 0 ? `Its ${files === 1 ? '1 file stays' : `${files} files stay`} in your library.` : '',
    courses > 0 ? `It will be removed from ${courseCount(courses)}, so students there won't see the folder.` : '',
  ].filter(Boolean)
  return (
    <AlertDialog
      open={open}
      title="Delete this folder?"
      description={(
        <>
          <span className="block font-semibold text-dashboard-foreground">{name}</span>
          {parts.length ? <span className="mt-1 block">{parts.join(' ')}</span> : null}
          {error ? <span role="alert" className="mt-2 block text-dashboard-danger">{error}</span> : null}
        </>
      )}
      confirmLabel="Delete folder"
      pending={pending}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
}

function courseCount(count: number) {
  return courseCountText(count)
}
