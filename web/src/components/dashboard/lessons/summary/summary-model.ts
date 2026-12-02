import type { StaffSummary, StudentSummary, SummaryInput, SummaryMark } from '@/lib/lesson-summary-api'

/*
 * The summary editor's state and the text it makes (08 SM-01, SM-04, SM-05). Pure, so it is tested without a page.
 *
 * Step 7 supplies the linked Homework items from the summary API and the editor's `homeworkSlot`.
 */
export const SUMMARY_HOMEWORK_ENABLED = true

export const WENT_WELL_PLACEHOLDER = 'e.g. Casey set up both equations without help and checked her answers by substituting back.'
export const WORK_ON_PLACEHOLDER = 'e.g. Mixing up signs when subtracting one equation from another (questions 3 and 5). Slow down on that step.'
export const COMPLETE_PROBLEM = 'Add what you covered and at least one comment before completing.'

export type StudentNote = { went_well: string; work_on: string; include_anyway: boolean }

export type Draft = {
  wentWell: string
  workOn: string
  /** Group: write a summary per student (the toggle Same for everyone is off). */
  perStudent: boolean
  noHomework: boolean
  kaviDraftUsed?: boolean
  topicIds: string[]
  extra: string[]
  /** "topicId:studentId" to the choice. */
  marks: Record<string, SummaryMark>
  students: Record<string, StudentNote>
}

export const markKey = (topicId: string, studentId: string) => `${topicId}:${studentId}`

/**
 * The first draft for a lesson. A saved summary wins. Otherwise the topics the tutor ticked in the classroom start
 * ticked ("Ticked in the lesson"); nothing else does (00 section 17).
 */
export function draftFrom(data: StaffSummary): Draft {
  const saved = data.summary
  const students: Record<string, StudentNote> = {}
  for (const row of data.students_notes) students[row.student_id] = { went_well: row.went_well ?? '', work_on: row.work_on ?? '', include_anyway: row.include_anyway }
  return {
    wentWell: saved?.went_well ?? '',
    workOn: saved?.work_on ?? '',
    perStudent: saved?.per_student ?? false,
    noHomework: saved?.no_homework ?? false,
    ...(saved?.kavi_draft_used ? { kaviDraftUsed: true } : {}),
    topicIds: saved ? [...data.topic_ids] : [...data.ticked_in_lesson_topic_ids],
    extra: saved ? [...saved.extra_covered] : [],
    marks: Object.fromEntries(data.marks.map((row) => [markKey(row.topic_id, row.student_id), row.mark])),
    students,
  }
}

/** What goes to the API. Marks for topics that are no longer ticked, and overrides with nothing in them, are left out. */
export function inputFrom(draft: Draft): SummaryInput {
  const ticked = new Set(draft.topicIds)
  return {
    went_well: draft.wentWell,
    work_on: draft.workOn,
    per_student: draft.perStudent,
    no_homework: draft.noHomework,
    ...(draft.kaviDraftUsed ? { kavi_draft_used: true } : {}),
    topic_ids: draft.topicIds,
    extra_covered: draft.extra.map((line) => line.trim()).filter(Boolean),
    marks: Object.entries(draft.marks).flatMap(([key, mark]) => {
      const [topic_id, student_id] = key.split(':')
      return ticked.has(topic_id) ? [{ topic_id, student_id, mark }] : []
    }),
    students: Object.entries(draft.students).flatMap(([student_id, note]) => (
      note.went_well.trim() || note.work_on.trim() || note.include_anyway
        ? [{ student_id, went_well: note.went_well.trim() || null, work_on: note.work_on.trim() || null, include_anyway: note.include_anyway }]
        : []
    )),
  }
}

/** Complete needs one ticked item and something in either comment box (08 SM-01 Validation). Kavi's picks never count. */
export function summaryProblem(draft: Draft): { message: string; covered: boolean; comment: boolean } | null {
  const covered = draft.topicIds.length > 0 || draft.extra.some((line) => line.trim())
  const comment = Boolean(draft.wentWell.trim() || draft.workOn.trim() || Object.values(draft.students).some((note) => note.went_well.trim() || note.work_on.trim()))
  return covered && comment ? null : { message: COMPLETE_PROBLEM, covered, comment }
}

export const sameDraft = (a: Draft, b: Draft) => JSON.stringify(inputFrom(a)) === JSON.stringify(inputFrom(b))

export const MARK_LABEL: Record<SummaryMark, string> = { got_it: 'Got it', needs_more_work: 'Needs more work' }

/** What a student sees (the Preview dialog and Copy summary): no lesson notes, no unticked picks. */
export type StudentView = {
  title: string
  dateText: string
  covered: Array<{ title: string; mark: SummaryMark | null; topicId?: string }>
  extra: string[]
  wentWell: string
  workOn: string
  homework: StaffSummary['homework']
}

/** The student-facing view of one student from the draft. A group student's own text wins over the shared text. */
export function viewFor(draft: Draft, data: Pick<StaffSummary, 'topics' | 'homework'>, studentId: string | null, title: string, dateText: string): StudentView {
  const note = studentId ? draft.students[studentId] : undefined
  const topics = new Map(data.topics.map((topic) => [topic.id, topic.title]))
  return {
    title,
    dateText,
    covered: draft.topicIds.flatMap((id) => (topics.has(id) ? [{ title: topics.get(id) as string, mark: studentId ? draft.marks[markKey(id, studentId)] ?? null : null, topicId: id }] : [])),
    extra: draft.extra.map((line) => line.trim()).filter(Boolean),
    wentWell: note?.went_well.trim() || draft.wentWell.trim(),
    workOn: note?.work_on.trim() || draft.workOn.trim(),
    homework: data.homework,
  }
}

export function viewFromStudent(summary: StudentSummary, title: string, dateText: string): StudentView {
  return {
    title,
    dateText,
    covered: summary.covered.map((item) => ({ title: item.title, mark: item.mark, topicId: item.topic_id })),
    extra: summary.extra_covered,
    wentWell: summary.went_well.trim(),
    workOn: summary.work_on.trim(),
    homework: summary.homework,
  }
}

/** Plain text, ready to paste into WhatsApp or an email (08 SM-05 Copy summary). */
export function summaryAsText(view: StudentView): string {
  const covered = [...view.covered.map((item) => (item.mark ? `${item.title} (${MARK_LABEL[item.mark]})` : item.title)), ...view.extra]
  const parts = [`${view.title}, ${view.dateText}`]
  if (covered.length) parts.push(`What we covered\n${covered.map((line) => `- ${line}`).join('\n')}`)
  if (view.wentWell) parts.push(`What went well\n${view.wentWell}`)
  if (view.workOn) parts.push(`What to work on\n${view.workOn}`)
  return parts.join('\n\n')
}

export type OutcomeChip = 'taught' | 'knows_it' | 'needs_work' | 'waiting'

/** The chip beside a topic on the Summary tab: Waiting for review while a course plan row is open, else the accepted status. */
export function outcomeFor(data: Pick<StaffSummary, 'outcomes'>, topicId: string): OutcomeChip | null {
  const rows = data.outcomes.filter((row) => row.topic_id === topicId)
  if (rows.some((row) => row.state === 'pending')) return 'waiting'
  const accepted = rows.filter((row) => row.state === 'accepted').map((row) => row.proposed_status)
  if (accepted.includes('needs_work')) return 'needs_work'
  if (accepted.includes('taught')) return 'taught'
  if (accepted.includes('knows_it')) return 'knows_it'
  return null
}

export const pendingChangeCount = (data: Pick<StaffSummary, 'outcomes'>) => data.outcomes.filter((row) => row.state === 'pending').length

/** "Edited 27 Nov, 6:10 PM" (08 SM-04), in the lesson's zone when it is known. */
export function editedText(iso: string, timeZone?: string) {
  const at = new Date(iso)
  const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone }).format(at)
  const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(at)
  return `Edited ${day}, ${time}`
}
