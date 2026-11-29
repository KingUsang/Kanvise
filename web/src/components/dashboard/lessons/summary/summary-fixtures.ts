import type { StaffSummary } from '@/lib/lesson-summary-api'

/** Made-up summaries for the tests and the design preview. */

const T_FACTOR = 'p-1'
const T_GRAPHS = 'p-2'

export function fixtureSummary(over: Partial<StaffSummary> = {}): StaffSummary {
  return {
    state: 'awaiting',
    nobody_came: false,
    closed: null,
    missed: null,
    summary: null,
    topic_ids: [],
    ticked_in_lesson_topic_ids: [],
    marks: [],
    students_notes: [],
    students: [
      { id: 's-1', first_name: 'Alex', last_name: 'Thompson', joined: true, included: true },
      { id: 's-2', first_name: 'Casey', last_name: 'Davis', joined: true, included: true },
    ],
    topics: [
      { id: T_FACTOR, title: 'Factorising', module_title: 'Equations', position: 1, objectives: [{ id: 'o-1', text: 'Take out a common factor', ticked_in_lesson: false }, { id: 'o-2', text: 'Factorise a quadratic', ticked_in_lesson: false }] },
      { id: T_GRAPHS, title: 'Graphs', module_title: 'Equations', position: 2, objectives: [] },
    ],
    plan: { total: 32, covered: 12 },
    outcomes: [],
    notes: { body: '', updated_at: null },
    undo_until: null,
    homework: null,
    ...over,
  }
}

/** A completed summary for one student, as the lesson page shows it. */
export function fixtureComplete(over: Partial<StaffSummary> = {}): StaffSummary {
  return fixtureSummary({
    state: 'complete',
    summary: { status: 'complete', went_well: 'Set up both equations without help.', work_on: 'Signs when subtracting (questions 3 and 5).', per_student: false, no_homework: false, extra_covered: ['Checking by substitution'], completed_at: '2037-03-02T17:00:00.000Z', edited_at: null },
    topic_ids: [T_FACTOR, T_GRAPHS],
    marks: [{ topic_id: T_FACTOR, student_id: 's-1', mark: 'needs_more_work' }],
    students: [{ id: 's-1', first_name: 'Alex', last_name: 'Thompson', joined: true, included: true }],
    outcomes: [
      { topic_id: T_FACTOR, student_id: 's-1', proposed_status: 'needs_work', state: 'pending' },
      { topic_id: T_GRAPHS, student_id: 's-1', proposed_status: 'knows_it', state: 'accepted' },
    ],
    notes: { body: 'PRIVATE: Alex rushes the sign step', updated_at: '2037-03-02T16:30:00.000Z' },
    ...over,
  })
}
