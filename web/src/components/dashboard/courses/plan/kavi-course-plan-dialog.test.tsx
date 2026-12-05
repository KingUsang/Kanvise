import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CoursePlanDraft } from '@/lib/kavi/types'

const mocks = vi.hoisted(() => ({
  saveKaviCoursePlanDraft: vi.fn(),
  stopKaviRequest: vi.fn(),
  stream: {
    phase: 'idle' as 'idle' | 'preparing' | 'retrying' | 'done' | 'error' | 'stopped',
    requestId: null as string | null,
    items: [] as any[],
    expectedItems: null as number | null,
    draftId: null as string | null,
    draft: null as CoursePlanDraft | null,
    errorMessage: null as string | null,
    retryable: false,
    start: vi.fn(),
    stop: vi.fn(),
    reset: vi.fn(),
  },
}))

vi.mock('@/lib/course-plan-api', () => ({
  saveKaviCoursePlanDraft: mocks.saveKaviCoursePlanDraft,
}))
vi.mock('@/lib/kavi/api', () => ({
  stopKaviRequest: mocks.stopKaviRequest,
  submitKaviFeedback: vi.fn(),
  updateKaviDraftStatus: vi.fn().mockResolvedValue({}),
}))
vi.mock('@/lib/kavi/hooks', () => ({
  useKaviStream: () => mocks.stream,
}))

import { CoursePlanDraftDialog, promptShortfall } from './kavi-course-plan-dialog'

const COURSE = {
  id: 'course-1',
  name: 'Algebra 1',
  subject: 'Mathematics',
  level: 'SS 1',
  description: 'Linear equations and functions',
}

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.stream.phase = 'idle'
  mocks.stream.requestId = null
  mocks.stream.items = []
  mocks.stream.expectedItems = null
  mocks.stream.draftId = null
  mocks.stream.draft = null
  mocks.stream.errorMessage = null
  mocks.stream.retryable = false
})

describe('CoursePlanDraftDialog (04 CRS-06)', () => {
  it('enforces >= 20 char prompt and streams with continue_in_background', () => {
    render(
      <CoursePlanDraftDialog
        open
        course={{ ...COURSE, description: null }}
        levelOptions={['JSS 1', 'SS 1']}
        recoveredDraft={null}
        recoveredDraftId={null}
        inProgressRequestId={null}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        onStartBlank={vi.fn()}
      />,
    )

    const generateBtn = screen.getByRole('button', { name: 'Generate plan' })
    expect(generateBtn).toBeDisabled()
    expect(screen.getByText(/Kavi needs at least 3 words and 20 characters/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('What should this course cover?'), {
      target: { value: 'Teach linear equations, inequalities, and functions over 8 weeks' },
    })
    expect(generateBtn).toBeEnabled()
    fireEvent.click(generateBtn)

    expect(mocks.stream.start).toHaveBeenCalledWith({
      course_id: 'course-1',
      prompt: 'Teach linear equations, inequalities, and functions over 8 weeks',
      level: 'SS 1',
      continue_in_background: true,
    })
  })

  it('closes without cancelling stream when running in background, and saves completed draft', async () => {
    const onClose = vi.fn()
    const onSaved = vi.fn()
    mocks.stream.phase = 'done'
    mocks.stream.draftId = 'draft-1'
    mocks.stream.draft = {
      modules: [
        {
          title: 'Foundations',
          description: 'Variables and expressions',
          why_this_order: 'Starts from arithmetic fluency.',
          topics: [{ title: 'Variables', objectives: ['Write expressions'] }],
        },
      ],
    }
    mocks.saveKaviCoursePlanDraft.mockResolvedValue({ plan: { status: 'draft' } })

    render(
      <CoursePlanDraftDialog
        open
        course={COURSE}
        levelOptions={[]}
        recoveredDraft={null}
        recoveredDraftId={null}
        inProgressRequestId={null}
        onClose={onClose}
        onSaved={onSaved}
        onStartBlank={vi.fn()}
      />,
    )

    expect(screen.getByText('1 module · 1 topic · 1 objective')).toBeInTheDocument()
    expect(screen.getByText('Why this order: Starts from arithmetic fluency.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }))
    await waitFor(() =>
      expect(mocks.saveKaviCoursePlanDraft).toHaveBeenCalledWith('course-1', {
        draft_id: 'draft-1',
        modules: mocks.stream.draft?.modules,
      }),
    )
    expect(onSaved).toHaveBeenCalled()
    expect(mocks.stream.stop).not.toHaveBeenCalled()
  })

  it('allows closing dialog while background request is active without calling stop', () => {
    const onClose = vi.fn()
    render(
      <CoursePlanDraftDialog
        open
        course={COURSE}
        levelOptions={[]}
        recoveredDraft={null}
        recoveredDraftId={null}
        inProgressRequestId="req-bg-1"
        onClose={onClose}
        onSaved={vi.fn()}
        onStartBlank={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Close and continue in background' }))
    expect(onClose).toHaveBeenCalledOnce()
    expect(mocks.stopKaviRequest).not.toHaveBeenCalled()
  })
})

describe('promptShortfall (04 CRS-06)', () => {
  it('says what is missing, words and characters both counted', () => {
    expect(promptShortfall('')).toMatch(/3 more words and 20 more characters/)
    expect(promptShortfall('Supercalifragilistic expialidocious')).toMatch(/: 1 more word\.$/)
    expect(promptShortfall('a b c d')).toMatch(/: 13 more characters\.$/)
    expect(promptShortfall('Quadratics for two GCSE students')).toBeNull()
  })
})
