import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  submitKaviFeedback: vi.fn(),
  updateKaviDraftStatus: vi.fn(),
}))

vi.mock('@/lib/kavi/api', () => mocks)

import { KaviDraftFooter } from './kavi-draft-footer'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.submitKaviFeedback.mockResolvedValue({ id: 'fb-1' })
  mocks.updateKaviDraftStatus.mockResolvedValue({ id: 'draft-1', status: 'discarded' })
})

afterEach(cleanup)

describe('KaviDraftFooter', () => {
  it('submits thumbs-up feedback immediately', async () => {
    render(<KaviDraftFooter draftId="draft-1" feature="lesson_plan" />)
    fireEvent.click(screen.getByRole('button', { name: 'Helpful draft' }))
    await waitFor(() =>
      expect(mocks.submitKaviFeedback).toHaveBeenCalledWith({
        draft_id: 'draft-1',
        feature: 'lesson_plan',
        rating: 'up',
      }),
    )
    expect(await screen.findByText('Thanks for your feedback.')).toBeInTheDocument()
  })

  it('expands reason chips and text comment on thumbs-down and submits', async () => {
    render(<KaviDraftFooter draftId="draft-1" feature="lesson_plan" />)
    fireEvent.click(screen.getByRole('button', { name: 'Needs improvement' }))
    fireEvent.click(screen.getByRole('button', { name: 'Wrong level' }))
    fireEvent.change(screen.getByLabelText('Feedback details'), {
      target: { value: 'Too advanced for JSS1' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))

    await waitFor(() =>
      expect(mocks.submitKaviFeedback).toHaveBeenCalledWith({
        draft_id: 'draft-1',
        feature: 'lesson_plan',
        rating: 'down',
        reason_chip: 'wrong_level',
        text: 'Too advanced for JSS1',
      }),
    )
    expect(await screen.findByText('Thanks for your feedback.')).toBeInTheDocument()
  })

  it('marks draft discarded and calls onDiscard when Discard is clicked', () => {
    const onDiscard = vi.fn()
    render(<KaviDraftFooter draftId="draft-1" feature="course_plan" onDiscard={onDiscard} />)
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(mocks.updateKaviDraftStatus).toHaveBeenCalledWith('draft-1', 'discarded')
    expect(onDiscard).toHaveBeenCalled()
  })
})
