import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StartingCheckCard } from './starting-check-tutor'

const mocks = vi.hoisted(() => ({
  plan: vi.fn(),
  create: vi.fn(),
  save: vi.fn(),
  send: vi.fn(),
  listChecks: vi.fn(),
  results: vi.fn(),
  acceptResults: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
  availability: { configured: true, features: { starting_check_questions: false, suggested_topic_order: false } } as any,
  streamFeature: vi.fn(),
  updateDraftStatus: vi.fn(),
}))
vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'acc-1' }))
vi.mock('@/lib/course-plan-api', () => ({ fetchCoursePlan: mocks.plan, setTopicStatus: vi.fn(), orderNext: vi.fn() }))
vi.mock('@/lib/starting-checks-api', () => ({
  createStartingCheck: mocks.create,
  saveStartingCheck: mocks.save,
  sendStartingCheck: mocks.send,
  fetchCourseStartingChecks: mocks.listChecks,
  fetchStartingCheckResults: mocks.results,
  acceptStartingCheckResults: mocks.acceptResults,
}))
vi.mock('@/lib/kavi/api', () => ({
  fetchKaviAvailability: vi.fn(async () => mocks.availability),
  fetchLatestKaviDraft: vi.fn(async () => ({ in_progress: false, active_request_id: null, draft: null })),
  streamKaviFeature: mocks.streamFeature,
  updateKaviDraftStatus: mocks.updateDraftStatus,
  stopKaviRequest: vi.fn().mockResolvedValue({}),
  submitKaviFeedback: vi.fn().mockResolvedValue({}),
  mapKaviErrorMessage: () => 'Error',
}))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: mocks.info } }))

const students = [{ id: 's-1', first_name: 'Casey', last_name: 'Davis', has_email: false, state: 'enrolled' as const }]
const plan = { modules: [{ id: 'm-1', title: 'Algebra', topics: [{ id: 't-1', title: 'Linear equations' }] }] }

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.availability = { configured: true, features: { starting_check_questions: false, suggested_topic_order: false } }
  mocks.plan.mockResolvedValue(plan)
  mocks.listChecks.mockResolvedValue([])
  mocks.results.mockResolvedValue([])
  mocks.acceptResults.mockResolvedValue({ accepted: 1 })
  mocks.updateDraftStatus.mockResolvedValue({})
  mocks.create.mockResolvedValue({ id: 'check-1', questions: [] })
  mocks.save.mockResolvedValue({ id: 'check-1', questions: [] })
  mocks.send.mockResolvedValue({ students: [{ id: 's-1', name: 'Casey Davis', link: 'http://localhost/starting-check/abc', message: "Hi Casey, here's your starting check: http://localhost/starting-check/abc", whatsapp_url: 'https://wa.me/2348012345678?text=check' }] })
})

function renderCard() {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><StartingCheckCard courseId="course-1" courseName="Algebra" students={students} /></QueryClientProvider>)
}

describe('Tutor Starting Check surfaces', () => {
  it('opens the responsive send flow with selected Student and plan topics', async () => {
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'Send a starting check' }))
    const dialog = await screen.findByRole('dialog', { name: 'Send a starting check' })
    expect(await within(dialog).findByText('Linear equations')).toBeInTheDocument()
    expect(within(dialog).getByRole('checkbox', { name: /Casey Davis/ })).toBeChecked()
    expect(within(dialog).getByRole('button', { name: 'Write the questions' })).toBeDisabled()
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Linear equations/ }))
    expect(within(dialog).getByRole('button', { name: 'Write the questions' })).toBeEnabled()
  })

  it('requires complete questions and sends a personal link after the editor', async () => {
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'Send a starting check' }))
    const sendDialog = await screen.findByRole('dialog', { name: 'Send a starting check' })
    fireEvent.click(within(sendDialog).getByRole('checkbox', { name: /Linear equations/ }))
    fireEvent.click(within(sendDialog).getByRole('button', { name: 'Write the questions' }))
    const editor = await screen.findByRole('dialog', { name: 'Write the questions' })
    expect(within(editor).getByRole('button', { name: 'Send starting check' })).toBeDisabled()
    const fillQuestion = (text: string) => {
      fireEvent.change(within(editor).getByLabelText('Question'), { target: { value: text } })
      const options = [1, 2, 3, 4].map((index) => within(editor).getByRole('textbox', { name: `Answer option ${index}` }))
      options.forEach((option, index) => fireEvent.change(option, { target: { value: String(index + 1) } }))
    }
    fillQuestion('What is x when x + 1 = 2?')
    fireEvent.click(within(editor).getByRole('button', { name: 'Question 2' }))
    fillQuestion('What is x when x + 2 = 4?')
    fireEvent.click(within(editor).getByRole('button', { name: /Send starting check/ }))
    await waitFor(() => expect(mocks.send).toHaveBeenCalledWith('check-1'))
    const results = await screen.findByRole('dialog', { name: 'Starting check sent' })
    expect(results).toHaveTextContent('Copy message')
    expect(within(results).getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', 'https://wa.me/2348012345678?text=check')
  })

  it('reuses the created draft when delivery fails and the Tutor retries', async () => {
    mocks.send.mockRejectedValueOnce(new Error("We couldn't send the check."))
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'Send a starting check' }))
    const sendDialog = await screen.findByRole('dialog', { name: 'Send a starting check' })
    fireEvent.click(within(sendDialog).getByRole('checkbox', { name: /Linear equations/ }))
    fireEvent.click(within(sendDialog).getByRole('button', { name: 'Write the questions' }))
    const editor = await screen.findByRole('dialog', { name: 'Write the questions' })
    const fill = (text: string) => {
      fireEvent.change(within(editor).getByLabelText('Question'), { target: { value: text } })
      ;[1, 2, 3, 4].forEach((index) => fireEvent.change(within(editor).getByRole('textbox', { name: `Answer option ${index}` }), { target: { value: String(index) } }))
    }
    fill('First question')
    fireEvent.click(within(editor).getByRole('button', { name: 'Question 2' }))
    fill('Second question')
    fireEvent.click(within(editor).getByRole('button', { name: /Send starting check/ }))
    expect(await within(await screen.findByRole('dialog', { name: 'Write the questions' })).findByRole('alert')).toHaveTextContent("We couldn't send the check.")
    fireEvent.click(screen.getByRole('button', { name: /Send starting check/ }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith('check-1', expect.objectContaining({ topic_ids: ['t-1'] })))
    expect(mocks.create).toHaveBeenCalledTimes(1)
  })

  it('previews Kavi starting check questions, surfaces skipped topics, and regenerates a single question', async () => {
    mocks.availability = {
      configured: true,
      features: { starting_check_questions: true, suggested_topic_order: true },
    }
    mocks.streamFeature
      .mockImplementationOnce(async ({ handlers }: any) => {
        handlers.onRequestId?.('req-sc-1')
        handlers.onStatus?.({ request_id: 'req-sc-1', feature: 'starting_check_questions', state: 'preparing', clear_items: false })
        handlers.onDone?.({
          request_id: 'req-sc-1',
          draft_id: 'draft-sc-1',
          feature: 'starting_check_questions',
          model: 'fake',
          draft: {
            questions: [
              { topic_id: 't-1', question_index: 1, stem: 'Solve x + 2 = 5', options: ['1', '2', '3', '4'], correct_index: 2 },
              { topic_id: 't-1', question_index: 2, stem: 'Solve 2x = 8', options: ['2', '4', '6', '8'], correct_index: 1 },
            ],
            skipped_topics: [{ topic_id: 't-2', topic_title: 'Revision', reason_code: 'topic_lacks_detail' }],
          },
        })
      })
      .mockImplementationOnce(async ({ handlers }: any) => {
        handlers.onDone?.({
          request_id: 'req-sc-2',
          draft_id: 'draft-sc-2',
          feature: 'starting_check_questions',
          model: 'fake',
          draft: {
            questions: [
              { topic_id: 't-1', question_index: 1, stem: 'Solve x - 1 = 4', options: ['3', '4', '5', '6'], correct_index: 2 },
            ],
            skipped_topics: [],
          },
        })
      })

    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'Send a starting check' }))
    const sendDialog = await screen.findByRole('dialog', { name: 'Send a starting check' })
    fireEvent.click(within(sendDialog).getByRole('checkbox', { name: /Linear equations/ }))

    const previewBtn = await within(sendDialog).findByRole('button', { name: 'Preview questions' })
    fireEvent.click(previewBtn)

    const editor = await screen.findByRole('dialog', { name: 'Write the questions' })
    expect(await within(editor).findByDisplayValue('Solve x + 2 = 5')).toBeInTheDocument()
    expect(within(editor).getByText(/Kavi couldn't write questions for .Revision./)).toBeInTheDocument()

    fireEvent.click(within(editor).getByRole('button', { name: 'Regenerate' }))
    expect(await within(editor).findByDisplayValue('Solve x - 1 = 4')).toBeInTheDocument()
  })

  it('opens View results for a sent check and allows accepting results', async () => {
    mocks.listChecks.mockResolvedValue([{ id: 'check-sent-1', course_id: 'course-1', status: 'sent', length: 'quick', sent_at: '2026-12-01T10:00:00Z', created_at: '2026-12-01T09:00:00Z' }])
    mocks.results.mockResolvedValue([
      {
        id: 'att-1',
        student_id: 's-1',
        started_at: '2026-12-01T10:05:00Z',
        finished_at: '2026-12-01T10:15:00Z',
        token_expires_at: null,
        results: [{ topic_id: 't-1', result: 'needs_work', correct_count: 0, question_count: 2 }],
      },
    ])

    renderCard()
    const viewBtn = await screen.findByRole('button', { name: 'View results' })
    fireEvent.click(viewBtn)

    const dialog = await screen.findByRole('dialog', { name: 'Starting check sent' })
    expect(await within(dialog).findByText("Didn't know it")).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Accept results' }))
    await waitFor(() =>
      expect(mocks.acceptResults).toHaveBeenCalledWith('check-sent-1', {
        student_id: 's-1',
        attempt_id: 'att-1',
        topic_ids: ['t-1'],
      }),
    )
  })
})
