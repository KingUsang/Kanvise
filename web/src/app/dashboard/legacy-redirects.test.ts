import { beforeEach, describe, expect, it, vi } from 'vitest'

const redirect = vi.hoisted(() => vi.fn((to: string) => { throw new Error(`REDIRECT ${to}`) }))
vi.mock('next/navigation', () => ({ redirect }))

import TimetablePage from './timetable/page'
import OldLessonPage from './schedule/[id]/page'
import AssignmentsRedirectPage from './assignments/page'
import MocksRedirectPage from './mocks/page'

describe('retired schedule and timetable addresses (I18, I30)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('sends the old Timetable address to the Calendar week', () => {
    expect(() => TimetablePage()).toThrow('REDIRECT /dashboard/schedule?view=week')
  })

  it('sends an old lesson address to the lesson page', async () => {
    await expect(OldLessonPage({ params: Promise.resolve({ id: 'abc-123' }) })).rejects.toThrow('REDIRECT /dashboard/lessons/abc-123')
  })

  it('does not let a crafted id leave the lessons path', async () => {
    await expect(OldLessonPage({ params: Promise.resolve({ id: 'a/../../settings' }) })).rejects.toThrow('REDIRECT /dashboard/lessons/a%2F..%2F..%2Fsettings')
  })
})

describe('old Homework and Quizzes URLs redirect to new pages (I12, step 7)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('sends /dashboard/assignments to /dashboard/homework', () => {
    expect(() => AssignmentsRedirectPage()).toThrow('REDIRECT /dashboard/homework')
  })

  it('sends /dashboard/mocks to /dashboard/quizzes', () => {
    expect(() => MocksRedirectPage()).toThrow('REDIRECT /dashboard/quizzes')
  })
})
