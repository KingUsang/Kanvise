import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }))
vi.mock('@/lib/api-request', () => ({ apiRequest: mocks.apiRequest }))
vi.mock('@/config/api', () => ({ getApiUrl: () => 'https://api.example.test' }))

import {
  cancelLesson, changeLessonsTutor, checkLessonClashes, emptyLessonFilters, fetchLesson, fetchLessonOptions, fetchLessons, lessonPersonName, lessonQueryKeys,
  rescheduleLesson, restoreLessons, saveLessonNotes, scheduleLessons, setLessonStudents, setLessonTopic, setLessonTutor,
} from './lessons-api'

const base = 'https://api.example.test/lesson-hub'
const lastCall = () => mocks.apiRequest.mock.calls[mocks.apiRequest.mock.calls.length - 1] as [string, string, RequestInit | undefined]
const bodyOf = () => JSON.parse(String(lastCall()[2]?.body))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.apiRequest.mockResolvedValue({ data: {} })
})

describe('lessons api', () => {
  it('reads the list, sending only the filters that are set', async () => {
    mocks.apiRequest.mockResolvedValue({
      data: [{ id: 'l1' }], pagination: { total: 51, page: 2, page_count: 2 }, counts: { all: 51 }, has_lessons: true, has_courses: true, truncated: false,
    })
    await expect(fetchLessons({ ...emptyLessonFilters, tab: 'upcoming', q: 'quad', student_id: 's-1', course_id: 'c-1', tutor_id: 't-1', sort: '-lesson', page: 2 })).resolves.toEqual({
      rows: [{ id: 'l1' }], total: 51, page: 2, pageCount: 2, counts: { all: 51 }, hasLessons: true, hasCourses: true, truncated: false,
    })
    expect(lastCall()[0]).toBe(`${base}?tab=upcoming&q=quad&student_id=s-1&course_id=c-1&tutor_id=t-1&sort=-lesson&page=2`)
    await fetchLessons()
    expect(lastCall()[0]).toBe(base)
    await fetchLessons({ tab: 'all', page: 1 })
    expect(lastCall()[0]).toBe(base)
  })

  it('sends the browser time zone with a date range, so the days mean the viewer\'s days', async () => {
    mocks.apiRequest.mockResolvedValue({ data: [], pagination: { total: 0, page: 1, page_count: 1 }, counts: {}, has_lessons: false, has_courses: false })
    await fetchLessons({ from: '2037-03-01', to: '2037-03-31' })
    const url = new URL(lastCall()[0])
    expect(url.searchParams.get('from')).toBe('2037-03-01')
    expect(url.searchParams.get('to')).toBe('2037-03-31')
    expect(url.searchParams.get('tz')).toBeTruthy()
  })

  it('reads options, with the plan of one course when asked', async () => {
    await fetchLessonOptions()
    expect(lastCall()[0]).toBe(`${base}/options`)
    await fetchLessonOptions('c 1')
    expect(lastCall()[0]).toBe(`${base}/options?course_id=c%201`)
  })

  it('reads one lesson and checks clashes', async () => {
    await fetchLesson('l/1')
    expect(lastCall()[0]).toBe(`${base}/l%2F1`)
    await checkLessonClashes({ course_id: 'c1', student_ids: ['s1'], timezone: 'Africa/Lagos', starts_at_local: '2037-03-02T16:00', duration_minutes: 60 })
    expect(lastCall()[0]).toBe(`${base}/clashes`)
    expect(lastCall()[2]?.method).toBe('POST')
  })

  it('sends each command to its own endpoint', async () => {
    await scheduleLessons({ course_id: 'c1', title: 'T', student_ids: ['s1'], timezone: 'UTC', starts_at_local: '2037-03-02T16:00', duration_minutes: 60 })
    expect([lastCall()[0], lastCall()[2]?.method]).toEqual([base, 'POST'])
    await rescheduleLesson('l1', { starts_at_local: '2037-03-03T10:00', scope: 'following' })
    expect([lastCall()[0], lastCall()[2]?.method, bodyOf()]).toEqual([`${base}/l1/reschedule`, 'POST', { starts_at_local: '2037-03-03T10:00', scope: 'following' }])
    await cancelLesson('l1', { scope: 'this', reason: 'Tutor unwell' })
    expect([lastCall()[0], bodyOf()]).toEqual([`${base}/l1/cancel`, { scope: 'this', reason: 'Tutor unwell' }])
    await restoreLessons(['l1', 'l2'])
    expect([lastCall()[0], bodyOf()]).toEqual([`${base}/restore`, { lesson_ids: ['l1', 'l2'] }])
    await saveLessonNotes('l1', 'Hello')
    expect([lastCall()[0], lastCall()[2]?.method, bodyOf()]).toEqual([`${base}/l1/notes`, 'PUT', { body: 'Hello' }])
    await setLessonTopic('l1', { plan_topic_id: null })
    expect([lastCall()[0], lastCall()[2]?.method, bodyOf()]).toEqual([`${base}/l1`, 'PATCH', { plan_topic_id: null }])
    await setLessonStudents('l1', ['s1'])
    expect([lastCall()[0], bodyOf()]).toEqual([`${base}/l1/students`, { student_ids: ['s1'] }])
    await setLessonTutor('l1', 't2')
    expect([lastCall()[0], bodyOf()]).toEqual([`${base}/l1/tutor`, { tutor_id: 't2' }])
    await changeLessonsTutor(['l1', 'l2'], 't2')
    expect([lastCall()[0], bodyOf()]).toEqual([`${base}/change-tutor`, { lesson_ids: ['l1', 'l2'], tutor_id: 't2' }])
  })

  it('names people and keys the cache by account', () => {
    expect(lessonPersonName({ first_name: 'Alex', last_name: 'Thompson' })).toBe('Alex Thompson')
    expect(lessonPersonName({ first_name: '', last_name: '' })).toBe('Student')
    expect(lessonQueryKeys.detail('a1', 'l1')).toEqual(['lessons', 'a1', 'detail', 'l1'])
    expect(lessonQueryKeys.options(null)).toEqual(['lessons', null, 'options', ''])
  })
})
