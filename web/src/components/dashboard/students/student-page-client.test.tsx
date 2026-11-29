import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '@/lib/api-request'
import type { StudentDetail } from '@/lib/students-api'

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  fetchStudent: vi.fn(), fetchNotes: vi.fn(), fetchCourseOptions: vi.fn(),
  updateStudent: vi.fn(), setRecordingConsent: vi.fn(), removeStudent: vi.fn(), resendInvite: vi.fn(), setRecordingAccess: vi.fn(),
  success: vi.fn(), info: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: mocks.replace, push: vi.fn() }), usePathname: () => '/dashboard/students/s-1' }))
vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: mocks.info } }))
vi.mock('@/lib/students-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/students-api')>()),
  fetchStudent: mocks.fetchStudent, fetchNotes: mocks.fetchNotes, fetchCourseOptions: mocks.fetchCourseOptions,
  updateStudent: mocks.updateStudent, setRecordingConsent: mocks.setRecordingConsent, removeStudent: mocks.removeStudent, resendInvite: mocks.resendInvite, setRecordingAccess: mocks.setRecordingAccess,
}))

import { StudentPageClient } from './student-page-client'

afterEach(cleanup)

const student = (over: Partial<StudentDetail> = {}): StudentDetail => ({
  id: 's-1', first_name: 'Casey', last_name: 'Davis', email: 'casey@example.com', phone: null, timezone: null, status: 'invited', invited_at: '2026-11-20T10:00:00Z', goal: null,
  courses: [], next_lesson: null, recording: { consent: false, recorded_by_name: null, recorded_at: null, can_watch: true }, can_manage: true, ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.fetchStudent.mockResolvedValue(student())
  mocks.fetchNotes.mockResolvedValue([])
  mocks.fetchCourseOptions.mockResolvedValue([])
})

function renderPage() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><StudentPageClient studentId="s-1" /></QueryClientProvider>)
}

describe('Student page flows', () => {
  it('shows Loading summary… and then the student', async () => {
    renderPage()
    expect(screen.getByRole('status')).toHaveTextContent('Loading summary…')
    expect(await screen.findByRole('heading', { level: 1, name: 'Casey Davis' })).toBeInTheDocument()
  })

  it('says so when the student is not found or not on the tutor courses', async () => {
    mocks.fetchStudent.mockRejectedValue(new ApiRequestError(404, 'Student not found', { code: 'NOT_FOUND' }))
    renderPage()
    expect(await screen.findByText(/couldn't find this student/)).toBeInTheDocument()
  })

  it('records consent after confirming, and toasts "Consent recorded."', async () => {
    mocks.setRecordingConsent.mockResolvedValue(student({ recording: { consent: true, recorded_by_name: 'Michael Chen', recorded_at: '2026-11-28T10:00:00Z', can_watch: true } }))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Record consent' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Record consent' }).at(-1) as HTMLElement)
    await waitFor(() => expect(mocks.setRecordingConsent).toHaveBeenCalledWith('s-1', true))
    expect(mocks.success).toHaveBeenCalledWith('Consent recorded.')
    expect(await screen.findByText('Consented')).toBeInTheDocument()
  })

  it('removes the student after confirming, toasts "Casey Davis removed." and returns to the list', async () => {
    mocks.removeStudent.mockResolvedValue(undefined)
    renderPage()
    await screen.findByRole('heading', { level: 1, name: 'Casey Davis' })
    fireEvent.click(screen.getAllByRole('button', { name: 'More actions' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove student' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove student' }))
    await waitFor(() => expect(mocks.removeStudent).toHaveBeenCalledWith('s-1'))
    expect(mocks.success).toHaveBeenCalledWith('Casey Davis removed.')
    expect(mocks.replace).toHaveBeenCalledWith('/dashboard/students')
  })

  describe('correcting the email', () => {
    async function correct(next: StudentDetail, invited: boolean) {
      mocks.updateStudent.mockResolvedValue({ data: next, invited })
      renderPage()
      await screen.findByRole('heading', { level: 1, name: 'Casey Davis' })
      fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0])
      fireEvent.change(await screen.findByLabelText('Email (optional)'), { target: { value: next.email as string } })
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
      await waitFor(() => expect(mocks.updateStudent).toHaveBeenCalledWith('s-1', expect.objectContaining({ email: next.email })))
    }

    it('stays on the page when the student keeps the same id, and says an invite went out', async () => {
      await correct(student({ email: 'casey.davis@example.com' }), true)
      await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Saved. We emailed Casey an invite.'))
      expect(mocks.replace).not.toHaveBeenCalled()
    })

    it('follows the student to the new page when the id changes, with the same toast', async () => {
      await correct(student({ id: 's-9', email: 'casey.davis@example.com' }), true)
      await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/dashboard/students/s-9'))
      expect(mocks.success).toHaveBeenCalledWith('Saved. We emailed Casey an invite.')
    })

    it('says "Changes saved." and still follows the new id when no invite went out', async () => {
      await correct(student({ id: 's-9', email: 'casey.davis@example.com' }), false)
      await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/dashboard/students/s-9'))
      expect(mocks.success).toHaveBeenCalledWith('Changes saved.')
    })
  })

  it('resends the invitation and names the address in the toast', async () => {
    mocks.resendInvite.mockResolvedValue({ email: 'casey@example.com' })
    renderPage()
    await screen.findByRole('heading', { level: 1, name: 'Casey Davis' })
    fireEvent.click(screen.getAllByRole('button', { name: 'More actions' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: /Resend invite/ }))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Invitation sent again to casey@example.com.'))
  })

  it('shows the hour wait message when the server refuses a resend', async () => {
    mocks.resendInvite.mockRejectedValue(new ApiRequestError(429, 'Sent less than an hour ago.', { code: 'RECENTLY_SENT' }))
    renderPage()
    await screen.findByRole('heading', { level: 1, name: 'Casey Davis' })
    fireEvent.click(screen.getAllByRole('button', { name: 'More actions' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: /Resend invite/ }))
    await waitFor(() => expect(mocks.info).toHaveBeenCalledWith('Sent less than an hour ago.'))
  })
})
