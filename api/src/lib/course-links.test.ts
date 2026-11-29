import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

const mocks = vi.hoisted(() => ({ db: null as any }))
vi.mock('./supabase', () => ({ supabase: { from: (table: string) => mocks.db.from(table), rpc: (name: string, args: unknown) => mocks.db.rpc(name, args) } }))

import { attachStudentsToCourse, detachStudentFromCourse, loadWaitingCourseLinks, productCourseName, productCoursesById, studentIdsOnCourse } from './course-links'

const A = 'account-1'
const OTHER = 'account-2'
const C1 = '10000000-0000-4000-8000-000000000001'
const C2 = '10000000-0000-4000-8000-000000000002'
const SAMPLE = '10000000-0000-4000-8000-000000000003'
const ARCHIVED = '10000000-0000-4000-8000-000000000004'
const SUBJECT = '10000000-0000-4000-8000-000000000005'
const FOREIGN = '10000000-0000-4000-8000-000000000006'
const S1 = '20000000-0000-4000-8000-000000000001'
const S2 = '20000000-0000-4000-8000-000000000002'

const course = (id: string, name: string, over: Record<string, unknown> = {}) => ({ id, school_id: A, kind: 'course', name, status: 'active', is_sample: false, ...over })

beforeEach(() => {
  mocks.db = createMemoryDb({
    courses: [
      course(C1, 'Algebra 1'), course(C2, 'Biology'), course(SAMPLE, 'Sample', { is_sample: true }), course(ARCHIVED, 'Old', { status: 'archived' }),
      course(SUBJECT, 'Subject', { kind: 'subject' }), course(FOREIGN, 'Elsewhere', { school_id: OTHER }),
    ],
    enrolments: [
      { school_id: A, student_id: S1, course_id: C1 }, { school_id: A, student_id: S1, programme_id: C2 },
      { school_id: A, student_id: S2, course_id: C2 }, { school_id: OTHER, student_id: S1, course_id: FOREIGN },
    ],
    pending_student_enrolments: [
      { school_id: A, student_profile_id: S2, course_id: C1, course: { id: C1, name: 'Algebra 1', colour: 'lime' } },
      { school_id: A, student_profile_id: S2, programme_id: C2 },
    ],
  })
})

describe('course links', () => {
  it('names only an active product course of the account', async () => {
    expect(await productCourseName(A, C1)).toBe('Algebra 1')
    for (const id of [SAMPLE, ARCHIVED, SUBJECT, FOREIGN, 'not-a-uuid', null]) expect(await productCourseName(A, id), String(id)).toBeNull()
  })

  it('keeps product courses among ids, in order, and drops the rest', async () => {
    expect(await productCoursesById(A, [C2, SAMPLE, C1, SUBJECT, FOREIGN, ARCHIVED, 'x'])).toEqual([{ id: C2, name: 'Biology' }, { id: C1, name: 'Algebra 1' }])
  })

  it('attaches in batches and adds up the counts', async () => {
    mocks.db.rpcHandlers.attach_students_to_course = (args: any) => ({ data: { enrolled: args.p_student_ids.length, pending: 1, already: 0, skipped: 0 } })
    const ids = Array.from({ length: 501 }, (_, index) => `30000000-0000-4000-8000-${String(index).padStart(12, '0')}`)
    const result = await attachStudentsToCourse(A, 'actor', C1, ids)
    expect(mocks.db.rpcCalls).toHaveLength(2)
    expect(result).toEqual({ enrolled: 501, pending: 2, already: 0, skipped: 0 })
    expect(mocks.db.rpcCalls[0].args).toMatchObject({ p_school_id: A, p_invited_by: 'actor', p_course_id: C1 })
  })

  it('passes a database refusal on', async () => {
    mocks.db.rpcHandlers.attach_students_to_course = () => ({ error: { code: 'P0001', message: 'COURSE_NOT_AVAILABLE' } })
    await expect(attachStudentsToCourse(A, 'actor', C1, [S1])).rejects.toMatchObject({ message: 'COURSE_NOT_AVAILABLE' })
  })

  it('finds who is on a course: enrolled and waiting, in this account, for a course or a programme id', async () => {
    expect([...(await studentIdsOnCourse(A, C1))].sort()).toEqual([S1, S2].sort())
    expect([...(await studentIdsOnCourse(A, C2))].sort()).toEqual([S1, S2].sort())
    expect([...(await studentIdsOnCourse(A, FOREIGN))]).toEqual([])
    await expect(studentIdsOnCourse(A, 'x,id.eq.y')).rejects.toThrow()
  })

  it('takes a student off one course, enrolled and waiting, and nothing else', async () => {
    await detachStudentFromCourse(A, S2, C1)
    expect(mocks.db.rows('pending_student_enrolments').map((row: any) => row.course_id ?? row.programme_id)).toEqual([C2])
    expect(mocks.db.rows('enrolments')).toHaveLength(4)
    await detachStudentFromCourse(A, S1, C1)
    expect(mocks.db.rows('enrolments').map((row: any) => `${row.student_id}:${row.course_id ?? row.programme_id}`).sort()).toEqual([`${S1}:${C2}`, `${S1}:${FOREIGN}`, `${S2}:${C2}`].sort())
    await expect(detachStudentFromCourse(A, S1, 'x,school_id.neq.y')).rejects.toThrow()
  })

  it('lists the product courses a student is waiting on', async () => {
    const links = await loadWaitingCourseLinks(A, [S1, S2])
    expect(links.get(S2)).toEqual([{ id: C1, name: 'Algebra 1', colour: 'lime' }])
    expect(links.has(S1)).toBe(false)
  })
})
