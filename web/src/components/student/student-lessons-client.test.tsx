import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ dashboard: { student: { first_name: 'Casey', last_name: 'Davis' }, school: { id: 's2', name: 'Okoro Tutoring' }, timezone: 'Europe/London' } as any }))
vi.mock('next/navigation', () => ({ usePathname: () => '/dashboard/student/lessons', useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock('@/config/api', () => ({ getApiUrl: () => 'https://api.test' }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => true }))
vi.mock('@/lib/authenticated-fetch', () => ({
  authenticatedApiFetch: async (url: string) => new Response(JSON.stringify(/lessons\/l1/.test(String(url))
    ? { data: { ...lesson, cancelled_at: null, cancel_reason: null } }
    : { data: [lesson], pagination: { page: 1, page_size: 50, total: 1, page_count: 1 }, counts: { upcoming: 1, past: 0 } }), { status: 200 }),
  authenticatedFetch: async () => new Response(JSON.stringify({ data: mocks.dashboard }), { status: 200 }),
}))

const lesson = { id: 'l1', title: 'Algebra', scheduled_at: '2030-03-04T10:00:00Z', ends_at: '2030-03-04T11:00:00Z', duration_minutes: 60, timezone: 'Europe/London', status: 'planned', starting_soon: false, topic: null, course: { id: 'c1', name: 'Algebra', subject: null, colour: null }, tutor: { id: 't1', first_name: 'Michael', last_name: 'Chen' }, account: { id: 's1', name: 'Chen Maths' } }

import { StudentLessonClient, StudentLessonsClient } from './student-lessons-client'

const mount = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>)

describe("student lessons use the device's zone, not the one saved in Me (Phase 3)", () => {
  beforeEach(() => { vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Asia/Tokyo' } as Intl.ResolvedDateTimeFormatOptions) })
  afterEach(() => { vi.restoreAllMocks() })

  it('shows the list in the device zone', async () => {
    mount(<StudentLessonsClient />)
    expect((await screen.findAllByText(/7:00/)).length).toBeGreaterThan(0)
  })

  it('shows one lesson in the device zone', async () => {
    mount(<StudentLessonClient lessonId="l1" />)
    expect(await screen.findByText(/7:00/)).toBeInTheDocument()
  })
})
