import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ refresh: vi.fn() }))

vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'acc-1' }))
vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  refreshKaviSuggestions: mocks.refresh,
}))

import { resetStudentKaviSuggestionRequestsForTests, useEnsureStudentKaviSuggestions } from './hooks'
import { kaviQueryKeys } from './query-keys'

function setup(draftId: string | null, enabled = true) {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const view = renderHook(() => useEnsureStudentKaviSuggestions({ studentId: 's-1', enabled, suggestions: { isSuccess: true, data: { draft_id: draftId } } }), { wrapper })
  return { client, ...view }
}

describe('student-page Kavi cards (06 STU-05)', () => {
  beforeEach(() => {
    resetStudentKaviSuggestionRequestsForTests()
    mocks.refresh.mockReset().mockResolvedValue({ status: 'ready', draft_id: 'd-1', cards: [{ title: 'Revisit surds' }] })
  })

  it('asks Kavi once when the student has no cards yet, and shows what comes back', async () => {
    const { client, rerender } = setup(null)
    await waitFor(() => expect(client.getQueryData(kaviQueryKeys.suggestions('acc-1', 'student', 's-1'))).toEqual({ draft_id: 'd-1', cards: [{ title: 'Revisit surds' }] }))
    expect(mocks.refresh).toHaveBeenCalledWith({ scope: 'student', student_id: 's-1', mode: 'sync' })
    rerender()
    setup(null)
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
  })

  it('does nothing when cards exist or Kavi suggestions are off', () => {
    setup('d-0')
    setup(null, false)
    expect(mocks.refresh).not.toHaveBeenCalled()
  })
})
