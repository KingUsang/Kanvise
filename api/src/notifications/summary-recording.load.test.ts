import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ selects: [] as Array<{ table: string; columns: string }>, lesson: null as any }))
vi.mock('../lib/supabase', () => {
  const chain = (table: string, columns: string) => {
    const q: any = {
      eq: () => q,
      maybeSingle: async () => ({ data: table === 'live_classes' ? state.lesson : null, error: null }),
    }
    state.selects.push({ table, columns })
    return q
  }
  return { supabase: { from: (table: string) => ({ select: (columns: string) => chain(table, columns) }) } }
})
vi.mock('../lib/student-course-access', () => ({ listCourseLearnerIds: vi.fn(async () => []) }))

import { loadSummaryToWrite } from './summary-recording'

beforeEach(() => { state.selects = []; state.lesson = null })

describe('loadSummaryToWrite', () => {
  // live_classes has two foreign keys to courses (course_id, and the composite
  // school_id+course_id from the tenant keys migration), so an unhinted
  // course:courses embed is rejected by PostgREST as ambiguous (PGRST201).
  it('embeds course and tutor through named foreign keys', async () => {
    await loadSummaryToWrite({ schoolId: 's1', lessonId: 'l1' } as any)
    const columns = state.selects.find((s) => s.table === 'live_classes')!.columns
    expect(columns).toContain('course:courses!live_classes_course_id_fkey(name)')
    expect(columns).toContain('tutor:user_profiles!live_classes_tutor_id_fkey(')
    expect(columns).not.toMatch(/courses\(name\)/)
  })

  it('returns the notification input for an overdue lesson with no summary', async () => {
    state.lesson = {
      id: 'l1', status: 'completed', ended_at: new Date(Date.now() - 48 * 3600_000).toISOString(),
      tutor_id: 't1', title: 'Algebra', course: { name: 'Maths' },
    }
    await expect(loadSummaryToWrite({ schoolId: 's1', lessonId: 'l1' } as any)).resolves.toMatchObject({
      id: 'l1', schoolId: 's1', tutorId: 't1', title: 'Algebra', courseName: 'Maths',
    })
  })
})
