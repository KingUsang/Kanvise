/*
 * The /setup checklist (02 SET-01 to SET-03). Rows exist for every step in the
 * spec, but a row is shown only once the screen it opens has shipped (HANDOFF
 * "Build order", hidden-links table). Counts read {n}/{rows shown} completed.
 */

export type SetupStepId = 'add_tutor' | 'add_students' | 'create_course' | 'course_plan' | 'schedule_lesson' | 'check_classroom' | 'get_paid'
export type SetupAccountType = 'independent' | 'centre'

/** Lessons ship after courses (4b). Kept as a named value so the rows and SETUP_SHIPPED_STEP read the same. */
const LESSONS_SHIP_STEP = 4.5

/**
 * The highest build step whose screens are live. Step 3 ships Add students and
 * Add a tutor, step 4 courses (4a) and lessons (4b), step 5 the classroom check.
 *
 * A row ships when `row.ships <= SETUP_SHIPPED_STEP`: Create a course and Build
 * the course plan have `ships: 4`, Schedule your first lesson `ships: 4.5`, and
 * Check your classroom `ships: 5` and opens the private test classroom (07 CR-10).
 */
export const SETUP_SHIPPED_STEP = 5

export type SetupFacts = {
  students: number | null
  /** Courses of the account's own, never the sample. */
  courses: number | null
  /** Courses whose plan is Active with at least one topic, never the sample. Null until the plan API reports it. */
  coursePlans: number | null
  lessons: number | null
  tutors: number | null
  /** The owner opened the test classroom once. Null or missing leaves the row unticked. */
  classroomChecked?: boolean | null
  /** The account has a payout bank account. Null or missing leaves the row unticked. */
  payoutAccount?: boolean | null
}

export type SetupRowDefinition = {
  id: SetupStepId
  title: string
  time: string
  reason: string
  button: string
  /** Where the button goes. */
  href: string
  /** The build step that ships the screen this row opens. */
  ships: number
  /** A second button beside the first, for example Add me as a tutor beside Add tutor (19 TM-10). */
  secondary?: { label: string; href: string }
  /** Only the course plan can be skipped. */
  skippable?: boolean
  /** The button opens a dialog on this page instead of going to another page. */
  opensDialog?: boolean
  /** Disabled until a course exists. */
  needsCourse?: boolean
}

const addStudents: SetupRowDefinition = {
  id: 'add_students', title: 'Add your students', time: '2 mins', ships: 3, href: '/dashboard/students?add=one',
  reason: 'Students are the people you teach. They get their lessons, homework and summaries in Kanvise.',
  button: 'Add students',
}

export const independentSetupRows: SetupRowDefinition[] = [
  addStudents,
  { id: 'create_course', title: 'Create a course', time: '2 mins', ships: 4, href: '/dashboard/courses?new=1', reason: 'A course pairs a student with you over time.', button: 'Create course' },
  { id: 'course_plan', title: 'Build the course plan', time: '2 mins', ships: 4, href: '/dashboard/courses', reason: "The topics you'll teach, so every lesson and summary ticks them off.", button: 'Build plan', skippable: true, needsCourse: true },
  { id: 'schedule_lesson', title: 'Schedule your first lesson', time: '1 min', ships: LESSONS_SHIP_STEP, href: '/dashboard/lessons?new=1', reason: 'Put it on the calendar so your student can see it.', button: 'Schedule lesson', needsCourse: true },
  { id: 'check_classroom', title: 'Check your classroom', time: '1 min', ships: 5, href: '/class/test', reason: 'Test your camera, microphone and speakers before a student is waiting.', button: 'Test classroom' },
  { id: 'get_paid', title: 'Get paid', time: '1 min', ships: 5, href: '/dashboard/payments', reason: "Add the bank account your students' payments go to.", button: 'Add bank account', skippable: true, opensDialog: true },
]

export const agencySetupRows: SetupRowDefinition[] = [
  { id: 'add_tutor', title: 'Add a tutor', time: '1 min', ships: 3, href: '/dashboard/tutors?add=tutor', reason: 'Tutors run the lessons. Add a colleague, or add yourself if you teach.', button: 'Add tutor', secondary: { label: 'Add me as a tutor', href: '/dashboard/tutors?add=me' } },
  addStudents,
  { id: 'create_course', title: 'Create a course', time: '2 mins', ships: 4, href: '/dashboard/courses?new=1', reason: 'A course pairs a student with a tutor over time.', button: 'Create course' },
  { id: 'course_plan', title: 'Build the course plan', time: '2 mins', ships: 4, href: '/dashboard/courses', reason: 'The topics the course will cover, so lessons and summaries tick them off.', button: 'Build plan', skippable: true, needsCourse: true },
  { id: 'schedule_lesson', title: 'Schedule the first lesson', time: '1 min', ships: LESSONS_SHIP_STEP, href: '/dashboard/lessons?new=1', reason: 'Put it on the calendar; the tutor and students get their links.', button: 'Schedule lesson', needsCourse: true },
  { id: 'get_paid', title: 'Get paid', time: '1 min', ships: 5, href: '/dashboard/payments', reason: "Add the bank account your students' payments go to.", button: 'Add bank account', skippable: true, opensDialog: true },
]

export type SetupRowState = 'done' | 'skipped' | 'todo'

export type SetupRow = SetupRowDefinition & {
  state: SetupRowState
  /** The first unfinished row. */
  next: boolean
  /** Why the button is disabled, as text (SET-01 rules). */
  disabledReason: string | null
}

export type SetupChecklist = {
  rows: SetupRow[]
  /** Rows done or skipped. */
  completed: number
  /** Rows shown. */
  total: number
  /** True when at least one row is shown and all are done or skipped. */
  allDone: boolean
  /** "{n}/{rows shown} completed" */
  label: string
}

/** Facts that tick a row. A count that could not be read leaves the row unticked. */
function isDone(id: SetupStepId, facts: SetupFacts) {
  switch (id) {
    case 'add_students': return (facts.students ?? 0) > 0
    case 'add_tutor': return (facts.tutors ?? 0) > 0
    case 'create_course': return (facts.courses ?? 0) > 0
    case 'schedule_lesson': return (facts.lessons ?? 0) > 0
    // Ticks when a course's plan is Active and has a topic (02 SET-01). The sample course never counts.
    case 'course_plan': return (facts.coursePlans ?? 0) > 0
    // Ticks once the test classroom has been opened (07 CR-10). It stays ticked on another visit.
    case 'check_classroom': return facts.classroomChecked === true
    case 'get_paid': return facts.payoutAccount === true
  }
}

export function buildSetupChecklist({
  accountType,
  facts,
  skippedSteps,
  shippedStep = SETUP_SHIPPED_STEP,
}: {
  accountType: SetupAccountType
  facts: SetupFacts
  skippedSteps: string[]
  shippedStep?: number
}): SetupChecklist {
  const definitions = (accountType === 'independent' ? independentSetupRows : agencySetupRows).filter((row) => row.ships <= shippedStep)
  const hasCourse = (facts.courses ?? 0) > 0
  let nextTaken = false
  const rows: SetupRow[] = definitions.map((definition) => {
    const skipped = Boolean(definition.skippable) && skippedSteps.includes(definition.id)
    const done = !skipped && isDone(definition.id, facts)
    const state: SetupRowState = done ? 'done' : skipped ? 'skipped' : 'todo'
    const next = state === 'todo' && !nextTaken
    if (next) nextTaken = true
    return {
      ...definition,
      state,
      next,
      disabledReason: state === 'todo' && definition.needsCourse && !hasCourse ? 'Create a course first.' : null,
    }
  })
  const completed = rows.filter((row) => row.state !== 'todo').length
  return {
    rows,
    completed,
    total: rows.length,
    allDone: rows.length > 0 && completed === rows.length,
    label: `${completed}/${rows.length} completed`,
  }
}

export type SetupState =
  | { eligible: false }
  | { eligible: true; accountType: SetupAccountType; skippedSteps: string[]; hasStudentsAnswer: boolean; facts: SetupFacts }
