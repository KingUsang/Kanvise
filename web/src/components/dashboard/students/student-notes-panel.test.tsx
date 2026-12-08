import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StudentNotesPanel } from './student-notes-panel'
import type { StudentNote } from '@/lib/students-api'

afterEach(cleanup)

const note = (over: Partial<StudentNote> = {}): StudentNote => ({ id: 'n-1', body: 'Gets anxious before tests', pinned: false, edited: false, created_at: '2026-11-27T10:00:00Z', author_name: 'Michael Chen', can_change: true, ...over })

function setup(notes: StudentNote[] = [note()]) {
  const handlers = { onClose: vi.fn(), onAdd: vi.fn().mockResolvedValue(undefined), onEdit: vi.fn().mockResolvedValue(undefined), onPin: vi.fn().mockResolvedValue(undefined), onDelete: vi.fn().mockResolvedValue(undefined) }
  render(<StudentNotesPanel open notes={notes} {...handlers} />)
  return handlers
}

describe('Student notes (STU-06)', () => {
  it('says who can see the notes and lists them with author and date', () => {
    setup([note({ edited: true, pinned: true })])
    expect(screen.getByText("Only you, your admins and the course's tutors can see these. Students never do.")).toBeInTheDocument()
    expect(screen.getByText('Michael Chen · 27 Nov')).toBeInTheDocument()
    expect(screen.getByText('Edited')).toBeInTheDocument()
    expect(screen.getByText('Pinned')).toBeInTheDocument()
  })

  it('adds a note of up to 2,000 characters', async () => {
    const { onAdd } = setup([])
    const box = screen.getByLabelText('Add a note')
    expect(box).toHaveAttribute('maxlength', '2000')
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.change(box, { target: { value: ' Prefers WhatsApp ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith('Prefers WhatsApp'))
    await waitFor(() => expect(box).toHaveValue(''))
  })

  it('edits, pins and deletes a note the person can change', async () => {
    const { onEdit, onPin, onDelete } = setup()
    fireEvent.click(screen.getByRole('button', { name: /^Edit/ }))
    fireEvent.change(screen.getByLabelText('Edit note'), { target: { value: 'Calmer now' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Save' }).at(-1) as HTMLElement)
    await waitFor(() => expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 'n-1' }), 'Calmer now'))
    fireEvent.click(screen.getByRole('button', { name: /^Pin/ }))
    await waitFor(() => expect(onPin).toHaveBeenCalledWith(expect.objectContaining({ id: 'n-1' }), true))
    fireEvent.click(screen.getByRole('button', { name: /^Delete/ }))
    expect(onDelete).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Delete note' }))
    await waitFor(() => expect(onDelete).toHaveBeenCalled())
  })

  it('shows no Edit, Pin or Delete on a note someone else wrote', () => {
    setup([note({ can_change: false })])
    expect(screen.queryByRole('button', { name: /^Edit/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument()
  })

  it('shows the error and keeps the text when saving fails', async () => {
    const { onAdd } = setup([])
    onAdd.mockRejectedValue(new Error("We couldn't save this note. Try again."))
    fireEvent.change(screen.getByLabelText('Add a note'), { target: { value: 'Hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("couldn't save this note")
    expect(screen.getByLabelText('Add a note')).toHaveValue('Hello')
  })
})
