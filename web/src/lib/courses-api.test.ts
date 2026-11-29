import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }))
vi.mock('@/lib/api-request', async () => {
  class ApiRequestError extends Error {
    status: number
    code: string | null
    details: unknown
    constructor(status: number, message: string, options: { code?: string | null; details?: unknown } = {}) {
      super(message)
      this.status = status
      this.code = options.code ?? null
      this.details = options.details
    }
  }
  return { apiRequest: mocks.apiRequest, ApiRequestError }
})
vi.mock('@/config/api', () => ({ getApiUrl: () => 'https://api.example.test' }))

import { ApiRequestError } from '@/lib/api-request'
import {
  addCourseStudents, addCourseTutors, archiveCourse, courseQueryKeys, createCourse, deleteCourse, deleteSampleCourse, editCourse, emptyCourseFilters,
  fetchCourse, fetchCourseOptionList, fetchCourses, fetchSampleCourse, futureLessonsOf, personName, removeCourseStudent, removeCourseTutor, restoreCourse,
} from './courses-api'

const base = 'https://api.example.test/course-hub'
const lastCall = () => mocks.apiRequest.mock.calls[mocks.apiRequest.mock.calls.length - 1] as [string, string, RequestInit | undefined]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.apiRequest.mockResolvedValue({ data: {} })
})

describe('courses api', () => {
  it('reads the list, sending only the filters that are set', async () => {
    mocks.apiRequest.mockResolvedValue({ data: [{ id: 'c1' }], pagination: { total: 51, page: 2, page_count: 2 }, has_courses: true, subjects: ['Maths'], sample_course_id: 'sample-1' })
    await expect(fetchCourses({ ...emptyCourseFilters, q: 'alg', status: 'trial', sort: '-course', page: 2, student_id: 's-1', tutor_id: 't-1', subject: 'Maths' })).resolves.toEqual({
      rows: [{ id: 'c1' }], total: 51, page: 2, pageCount: 2, hasCourses: true, subjects: ['Maths'], sampleCourseId: 'sample-1',
    })
    expect(lastCall()[0]).toBe(`${base}?q=alg&student_id=s-1&tutor_id=t-1&subject=Maths&status=trial&sort=-course&page=2`)
    await fetchCourses()
    expect(lastCall()[0]).toBe(base)
    await fetchCourses({ status: 'all', page: 1 })
    expect(lastCall()[0]).toBe(base)
  })

  it('has no sample id and no subjects when the API sends none', async () => {
    mocks.apiRequest.mockResolvedValue({ data: [], pagination: { total: 0, page: 1, page_count: 1 }, has_courses: false })
    await expect(fetchCourses()).resolves.toMatchObject({ subjects: [], sampleCourseId: null, hasCourses: false })
  })

  it('reads one course, escaping the id', async () => {
    mocks.apiRequest.mockResolvedValue({ data: { id: 'c 1' } })
    await expect(fetchCourse('c 1')).resolves.toEqual({ id: 'c 1' })
    expect(lastCall()[0]).toBe(`${base}/c%201`)
  })

  it('creates a course with the wizard values and the plain failure line', async () => {
    mocks.apiRequest.mockResolvedValue({ data: { id: 'new-1', name: 'Algebra 1', enrolled: 1, pending: 0 } })
    const input = { name: 'Algebra 1', subject: 'Maths', is_trial: false, student_ids: ['s-1'], tutor_ids: ['t-1'] }
    await createCourse(input)
    const [url, fallback, init] = lastCall()
    expect(url).toBe(base)
    expect(fallback).toBe("We couldn't create the course. Nothing was saved. Try again.")
    expect(init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' } })
    expect(JSON.parse(String(init?.body))).toEqual(input)
  })

  it('edits, archives, restores and deletes through the course routes', async () => {
    await editCourse('c1', { name: 'N', subject: 'S', description: null, colour: 'rose', is_trial: false })
    expect(lastCall()[0]).toBe(`${base}/c1`)
    expect(lastCall()[2]).toMatchObject({ method: 'PATCH' })
    expect(JSON.parse(String(lastCall()[2]?.body))).toEqual({ name: 'N', subject: 'S', description: null, colour: 'rose', is_trial: false })
    await archiveCourse('c1')
    expect([lastCall()[0], lastCall()[2]?.method, lastCall()[2]?.body]).toEqual([`${base}/c1/archive`, 'POST', undefined])
    await archiveCourse('c1', { cancelLessons: true })
    expect([lastCall()[0], lastCall()[2]?.method, JSON.parse(String(lastCall()[2]?.body))]).toEqual([`${base}/c1/archive`, 'POST', { cancel_lessons: true }])
    await restoreCourse('c1')
    expect([lastCall()[0], lastCall()[2]?.method]).toEqual([`${base}/c1/restore`, 'POST'])
    await deleteCourse('c1')
    expect([lastCall()[0], lastCall()[2]?.method]).toEqual([`${base}/c1`, 'DELETE'])
  })

  it('adds and removes students and tutors', async () => {
    await addCourseStudents('c1', ['s-1', 's-2'])
    expect([lastCall()[0], lastCall()[2]?.method, JSON.parse(String(lastCall()[2]?.body))]).toEqual([`${base}/c1/students`, 'POST', { student_ids: ['s-1', 's-2'] }])
    await removeCourseStudent('c1', 's-1')
    expect([lastCall()[0], lastCall()[2]?.method]).toEqual([`${base}/c1/students/s-1`, 'DELETE'])
    await addCourseTutors('c1', ['t-1'])
    expect([lastCall()[0], JSON.parse(String(lastCall()[2]?.body))]).toEqual([`${base}/c1/tutors`, { tutor_ids: ['t-1'] }])
    await removeCourseTutor('c1', 't-1')
    expect([lastCall()[0], lastCall()[2]?.method]).toEqual([`${base}/c1/tutors/t-1`, 'DELETE'])
  })

  it('reads the options for pickers, and the sample course', async () => {
    mocks.apiRequest.mockResolvedValue({ data: [{ id: 'c1', name: 'Algebra 1', colour: 'rose' }] })
    await expect(fetchCourseOptionList()).resolves.toEqual([{ id: 'c1', name: 'Algebra 1', colour: 'rose' }])
    expect(lastCall()[0]).toBe(`${base}/options`)
    mocks.apiRequest.mockResolvedValue({ data: { id: 'sample-1', name: 'Algebra 1 Small Group', students: [] } })
    await expect(fetchSampleCourse()).resolves.toEqual({ id: 'sample-1', name: 'Algebra 1 Small Group' })
    mocks.apiRequest.mockResolvedValue({ data: null })
    await expect(fetchSampleCourse()).resolves.toBeNull()
    await deleteSampleCourse()
    expect([lastCall()[0], lastCall()[2]?.method]).toEqual([`${base}/sample`, 'DELETE'])
  })

  it('reads the count from a refused archive, and only from that error', () => {
    expect(futureLessonsOf(new ApiRequestError(409, 'x', { code: 'FUTURE_LESSONS', details: { count: 3 } }))).toBe(3)
    expect(futureLessonsOf(new ApiRequestError(409, 'x', { code: 'FUTURE_LESSONS', details: {} }))).toBeNull()
    expect(futureLessonsOf(new ApiRequestError(409, 'x', { code: 'OTHER', details: { count: 3 } }))).toBeNull()
    expect(futureLessonsOf(new Error('x'))).toBeNull()
  })

  it('keys the queries by account so another account never reads them', () => {
    expect(courseQueryKeys.list('a-1', emptyCourseFilters)).not.toEqual(courseQueryKeys.list('a-2', emptyCourseFilters))
    expect(courseQueryKeys.detail('a-1', 'c1').slice(0, 2)).toEqual(courseQueryKeys.all('a-1'))
    expect(courseQueryKeys.sample('a-1').slice(0, 2)).toEqual(courseQueryKeys.all('a-1'))
  })

  it('names a person, with a fallback', () => {
    expect(personName({ first_name: 'Alex', last_name: 'Thompson' })).toBe('Alex Thompson')
    expect(personName({ first_name: '', last_name: '' })).toBe('Student')
  })
})
