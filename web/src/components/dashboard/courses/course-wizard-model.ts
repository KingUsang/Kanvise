import { courseColors, type CourseColor } from '@/components/ui/course-swatch'
import { SUBJECT_SUGGESTIONS } from '@/lib/onboarding-script'
import type { NewCourseInput } from '@/lib/courses-api'
import { trialName } from '@/lib/courses-format'
import { emptyPaymentValues, validatePayment, type PaymentValues } from '../payments/payment-model'

/*
 * The New course wizard's data and rules (04 CW-1 to CW-3), kept apart from
 * the screens so the validation wording and the one-to-one default can be
 * tested on their own.
 */

export const WIZARD_STEPS = ['Name and presentation', 'People', 'Price', 'Review and create'] as const
export const MAX_SEATS = 500

export const NAME_MAX = 80
export const DESCRIPTION_MAX = 500
export const SUBJECT_MAX = 60
/** Search appears above the student list once there are more than this many students (CW-2). */
export const SEARCH_THRESHOLD = 8

export type WizardValues = {
  name: string
  subject: string
  description: string
  colour: CourseColor
  isTrial: boolean
  studentIds: string[]
  tutorIds: string[]
  payment: PaymentValues
  /** Seats for a paid course. 1 is one-to-one. */
  seats: number
}

export type WizardStudent = { id: string; name: string; hasEmail: boolean }
export type WizardTutor = { id: string; name: string }

export type WizardErrors = {
  name?: string
  subject?: string
  students?: string
  tutors?: string
  seats?: string
  price?: string
  clientEmail?: string
}

/** Wording from 04 CW-1 and CW-2. */
export const WIZARD_MESSAGES = {
  name: 'Add a course name.',
  subject: 'Choose a subject.',
  students: 'Choose at least one student.',
  tutors: 'Choose at least one tutor.',
} as const

export function emptyWizardValues(colour: CourseColor, seats = 1): WizardValues {
  return { name: '', subject: '', description: '', colour, isTrial: false, studentIds: [], tutorIds: [], payment: emptyPaymentValues(), seats }
}

/** Seats a paid course opens with, from the onboarding answer: one-to-one is 1, small groups 5, both starts at 1. */
export function defaultSeats(classFormat: string | null | undefined) {
  return classFormat === 'small_groups' ? 5 : 1
}

/** CW-1 rules: a trial can leave the name empty, because it becomes "Trial: {student}". */
export function validateNameStep(values: Pick<WizardValues, 'name' | 'subject' | 'isTrial'>): WizardErrors {
  const errors: WizardErrors = {}
  const name = values.name.trim()
  if (values.isTrial ? name.length === 1 : name.length < 2) errors.name = WIZARD_MESSAGES.name
  if (!values.subject.trim()) errors.subject = WIZARD_MESSAGES.subject
  return errors
}

/** CW-2 rules. Independent tutors have no Tutors section, so they are never asked for one. */
export function validatePeopleStep(values: Pick<WizardValues, 'studentIds' | 'tutorIds'>, askTutors: boolean, options: { allowEmpty?: boolean } = {}): WizardErrors {
  const errors: WizardErrors = {}
  // A course that will be paid for may start with nobody: the payers become its students.
  if (values.studentIds.length === 0 && !options.allowEmpty) errors.students = WIZARD_MESSAGES.students
  if (askTutors && values.tutorIds.length === 0) errors.tutors = WIZARD_MESSAGES.tutors
  return errors
}

/** The Price step: a free course needs its students, a paid one needs a price and enough seats. */
export function validatePriceStep(values: Pick<WizardValues, 'payment' | 'seats' | 'studentIds'>): WizardErrors {
  const errors: WizardErrors = {}
  if (!values.payment.paid) {
    if (values.studentIds.length === 0) errors.students = WIZARD_MESSAGES.students
    return errors
  }
  const found = validatePayment(values.payment)
  if (found.price) errors.price = found.price
  if (found.clientEmail) errors.clientEmail = found.clientEmail
  if (!Number.isInteger(values.seats) || values.seats < 1 || values.seats > MAX_SEATS) errors.seats = `Seats are a whole number from 1 to ${MAX_SEATS}.`
  else if (values.studentIds.length > values.seats) errors.seats = `${values.studentIds.length} students are already on this course.`
  return errors
}

/** Something was typed or chosen, so closing the wizard asks "Discard this course?". */
export function wizardIsDirty(values: WizardValues, start: WizardValues, step: number) {
  return step > 0
    || values.name.trim() !== ''
    || values.description.trim() !== ''
    || values.subject !== start.subject
    || values.isTrial
    || values.colour !== start.colour
    || values.studentIds.length > 0
    || values.tutorIds.length > 0
    || values.payment.paid
}

/**
 * The colour the wizard opens on: random among the colours no active course
 * uses, or among the least used when every colour is taken (CW-1).
 */
export function pickStartColour(inUse: Array<string | null | undefined>, random: () => number = Math.random): CourseColor {
  const counts = new Map<string, number>(courseColors.map((colour) => [colour, 0]))
  for (const colour of inUse) if (colour && counts.has(colour)) counts.set(colour, (counts.get(colour) ?? 0) + 1)
  const fewest = Math.min(...counts.values())
  const pool = courseColors.filter((colour) => counts.get(colour) === fewest)
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
}

/** The Subject dropdown: the subjects from onboarding first, then the common ones and any already used on a course. */
export function subjectOptions(onboarding: string[], used: string[]) {
  const seen = new Set<string>()
  const out: string[] = []
  for (const subject of [...onboarding, ...used, ...SUBJECT_SUGGESTIONS]) {
    const trimmed = subject.trim()
    if (!trimmed || seen.has(trimmed.toLowerCase())) continue
    seen.add(trimmed.toLowerCase())
    out.push(trimmed)
  }
  return out
}

/** One-to-one is the default when the owner said so in onboarding (ONB-04); everything else gets the checkbox list. */
export function startsOneToOne(classFormat: string | null | undefined) {
  return classFormat === 'one_to_one'
}

/** The name CW-3 and the API use. A trial with no name becomes "Trial: {first student}". */
export function effectiveName(values: Pick<WizardValues, 'name' | 'isTrial' | 'studentIds'>, students: WizardStudent[]) {
  const name = values.name.trim()
  if (name || !values.isTrial) return name
  const first = students.find((student) => student.id === values.studentIds[0])
  if (!first) return 'Trial'
  const [firstName, ...rest] = first.name.split(' ')
  return trialName({ first_name: firstName, last_name: rest.join(' ') })
}

export function toNewCourseInput(values: WizardValues, students: WizardStudent[], askTutors: boolean): NewCourseInput {
  return {
    name: effectiveName(values, students),
    subject: values.subject.trim(),
    description: values.description.trim() || null,
    colour: values.colour,
    is_trial: values.isTrial,
    student_ids: values.studentIds,
    // An independent tutor is the tutor, and the API says so; an agency admin chooses.
    tutor_ids: askTutors ? values.tutorIds : [],
    ...(values.payment.paid ? { paid: true, seat_limit: values.seats } : {}),
  }
}

/** Case-insensitive filter for the student search box. */
export function filterByName<T extends { name: string }>(items: T[], term: string) {
  const needle = term.trim().toLowerCase()
  return needle ? items.filter((item) => item.name.toLowerCase().includes(needle)) : items
}

/** "0 of 12 selected" (CW-2). */
export function selectedLabel(selected: number, total: number) {
  return `${selected} of ${total} selected`
}
