import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StartingCheckCard } from './starting-check-tutor'

const mocks = vi.hoisted(() => ({
  plan: vi.fn(), create: vi.fn(), save: vi.fn(), send: vi.fn(), success: vi.fn(), info: vi.fn(),
}))
vi.mock('@/lib/course-plan-api', () => ({ fetchCoursePlan: mocks.plan }))
vi.mock('@/lib/starting-checks-api', () => ({ createStartingCheck: mocks.create, saveStartingCheck: mocks.save, sendStartingCheck: mocks.send, fetchStartingCheckResults: vi.fn().mockResolvedValue([]) }))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: mocks.info } }))

const students = [{ id: 's-1', first_name: 'Casey', last_name: 'Davis', has_email: false, state: 'enrolled' as const }]
const plan = { modules: [{ id: 'm-1', title: 'Algebra', topics: [{ id: 't-1', title: 'Linear equations' }] }] }

afterEach(cleanup)
beforeEach(() => { vi.clearAllMocks(); mocks.plan.mockResolvedValue(plan); mocks.create.mockResolvedValue({ id: 'check-1', questions: [] }); mocks.save.mockResolvedValue({ id: 'check-1', questions: [] }); mocks.send.mockResolvedValue({ students: [{ name: 'Casey Davis', link: 'http://localhost/starting-check/abc' }] }) })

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
    expect(await screen.findByRole('dialog', { name: 'Starting check sent' })).toHaveTextContent('Copy link')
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
})
