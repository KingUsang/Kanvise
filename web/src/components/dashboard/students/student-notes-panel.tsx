'use client'

import { useState } from 'react'
import { Pin, PinOff } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { AlertDialog } from '@/components/ui/dialog'
import { fieldControlClassName } from '@/components/ui/field'
import { Sheet } from '@/components/ui/sheet'
import { formatShortDate } from '@/lib/student-format'
import type { StudentNote } from '@/lib/students-api'

const NOTE_LIMIT = 2000

/**
 * Student notes (STU-06) as a side panel: add, edit, pin and delete private
 * notes about the student overall. The author and admins can change a note.
 */
export function StudentNotesPanel({ open, onClose, notes, onAdd, onEdit, onPin, onDelete }: {
  open: boolean
  onClose: () => void
  notes: StudentNote[]
  onAdd: (body: string) => Promise<void>
  onEdit: (note: StudentNote, body: string) => Promise<void>
  onPin: (note: StudentNote, pinned: boolean) => Promise<void>
  onDelete: (note: StudentNote) => Promise<void>
}) {
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null)
  const [noteToDelete, setNoteToDelete] = useState<StudentNote | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "We couldn't save this note. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} side="right" title="Student notes" description="Only you, your admins and the course's tutors can see these. Students never do.">
      <div className="space-y-5">
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault()
            if (!draft.trim()) return
            void run(async () => { await onAdd(draft.trim()); setDraft('') })
          }}
        >
          <label htmlFor="student-note-new" className="block text-sm font-medium text-dashboard-foreground">Add a note</label>
          <textarea id="student-note-new" rows={3} maxLength={NOTE_LIMIT} className={fieldControlClassName} value={draft} onChange={(event) => setDraft(event.target.value)} />
          <div className="flex items-center justify-between gap-3">
            <span className="text-dashboard-secondary text-dashboard-muted">{draft.length}/{NOTE_LIMIT}</span>
            <Button type="submit" variant="primary" pending={busy && !editing} disabled={!draft.trim()}>Save</Button>
          </div>
        </form>
        {error ? <Alert>{error}</Alert> : null}
        {notes.length === 0 ? <p className="text-dashboard-muted">No notes yet.</p> : (
          <ul className="divide-y divide-dashboard-outline">
            {notes.map((note) => (
              <li key={note.id} className="py-3">
                {editing?.id === note.id ? (
                  <div className="space-y-2">
                    <label htmlFor={`student-note-${note.id}`} className="sr-only">Edit note</label>
                    <textarea id={`student-note-${note.id}`} rows={3} maxLength={NOTE_LIMIT} className={fieldControlClassName} value={editing.body} onChange={(event) => setEditing({ id: note.id, body: event.target.value })} />
                    <div className="flex gap-2">
                      <Button variant="primary" pending={busy} disabled={!editing.body.trim()} onClick={() => void run(async () => { await onEdit(note, editing.body.trim()); setEditing(null) })}>Save</Button>
                      <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="whitespace-pre-wrap text-dashboard-foreground">{note.body}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-dashboard-secondary text-dashboard-muted">
                      {note.pinned ? <span className="inline-flex items-center gap-1 font-medium"><Pin aria-hidden="true" className="size-3.5" />Pinned</span> : null}
                      <span>{note.author_name} · {formatShortDate(note.created_at)}</span>
                      {note.edited ? <span>Edited</span> : null}
                    </p>
                    {note.can_change ? (
                      <div className="mt-1 flex flex-wrap gap-x-4">
                        <button type="button" disabled={busy} className="inline-flex min-h-11 items-center text-sm font-medium text-dashboard-primary underline underline-offset-2 disabled:opacity-50" onClick={() => setEditing({ id: note.id, body: note.body })}>Edit<span className="sr-only"> note</span></button>
                        <button type="button" disabled={busy} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-dashboard-primary underline underline-offset-2 disabled:opacity-50" onClick={() => void run(() => onPin(note, !note.pinned))}>
                          {note.pinned ? <PinOff aria-hidden="true" className="size-4" /> : <Pin aria-hidden="true" className="size-4" />}{note.pinned ? 'Unpin' : 'Pin'}<span className="sr-only"> note</span>
                        </button>
                        <button type="button" disabled={busy} className="inline-flex min-h-11 items-center text-sm font-medium text-dashboard-danger underline underline-offset-2 disabled:opacity-50" onClick={() => setNoteToDelete(note)}>Delete<span className="sr-only"> note</span></button>
                      </div>
                    ) : null}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <AlertDialog
        open={noteToDelete !== null}
        title="Delete this note?"
        description="This permanently removes the note for everyone."
        confirmLabel="Delete note"
        tone="danger"
        pending={busy}
        onConfirm={() => {
          if (!noteToDelete) return
          const target = noteToDelete
          void run(async () => {
            await onDelete(target)
            setNoteToDelete(null)
          })
        }}
        onCancel={() => setNoteToDelete(null)}
      />
    </Sheet>
  )
}
