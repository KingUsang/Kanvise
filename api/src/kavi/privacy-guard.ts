import { canFeatureReadLessonNotes, type KaviFeature } from './contracts'
import type { KaviRouteKind } from './store'

/**
 * Features allowed to include a student's first name in a prompt (DM-25):
 * "Student first names are sent only where the output needs them
 * (summary, feedback, Ask Kavi)."
 */
export const FEATURES_ALLOWED_STUDENT_FIRST_NAMES: ReadonlySet<KaviFeature> = new Set<KaviFeature>([
  'summary_from_recording',
  'summary_from_notes',
  'homework_feedback',
  'ask_kavi',
])

const ALWAYS_FORBIDDEN_KEY_PATTERNS: readonly RegExp[] = [
  /^student_?notes?$/i,
  /password/i,
  /token_?hash/i,
  /secret/i,
  /email/i,
  /phone/i,
  /whatsapp/i,
]

const LESSON_NOTES_KEY_PATTERN = /^lesson_?notes?$/i
const STUDENT_NAME_KEY_PATTERN = /^student_?(?:first_?)?names?$/i
const EMAIL_VALUE_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i

export class KaviPrivacyViolationError extends Error {
  readonly violationCode: string

  constructor(violationCode: string, message: string) {
    super(message)
    this.name = 'KaviPrivacyViolationError'
    this.violationCode = violationCode
  }
}

/**
 * Capability token proving a context builder is authorized to read a single
 * lesson's `lesson_notes` (00 §16, DM-25). Impossible to construct for any
 * feature other than `summary_from_notes` over `'stream'`.
 */
export interface LessonNotesAccessGrant {
  readonly __brand: 'LessonNotesAccessGrant'
  readonly schoolId: string
  readonly lessonId: string
}

export function issueLessonNotesAccessGrant(params: {
  feature: KaviFeature
  routeKind: KaviRouteKind
  schoolId: string
  lessonId: string
}): LessonNotesAccessGrant {
  if (!canFeatureReadLessonNotes(params.feature) || params.routeKind !== 'stream') {
    throw new KaviPrivacyViolationError(
      'forbidden_lesson_notes_access',
      `Feature "${params.feature}" (${params.routeKind}) is never allowed to read lesson_notes.`,
    )
  }
  return {
    __brand: 'LessonNotesAccessGrant',
    schoolId: params.schoolId,
    lessonId: params.lessonId,
  }
}

/**
 * Deeply inspects any assembled prompt context before it reaches a template or
 * external provider, enforcing DM-25 privacy rules as defense in depth:
 * - Never `student_notes`
 * - Never `lesson_notes` unless `feature === 'summary_from_notes'` and `routeKind === 'stream'`
 * - Never emails, phone numbers, passwords, or secrets
 * - Never student names on features that don't need them (e.g. `course_plan`, `quiz_questions`, `starting_check_questions`)
 */
export function assertPrivacySafePromptContext(params: {
  feature: KaviFeature
  routeKind: KaviRouteKind
  context: unknown
}): void {
  const allowLessonNotes =
    canFeatureReadLessonNotes(params.feature) && params.routeKind === 'stream'
  const allowStudentFirstNames = FEATURES_ALLOWED_STUDENT_FIRST_NAMES.has(params.feature)

  const visit = (node: unknown, path: string): void => {
    if (node === null || node === undefined) return
    if (typeof node === 'string') {
      if (EMAIL_VALUE_PATTERN.test(node)) {
        throw new KaviPrivacyViolationError(
          'email_in_prompt_context',
          `Email address detected in prompt context at "${path}".`,
        )
      }
      return
    }
    if (typeof node !== 'object') return

    if (Array.isArray(node)) {
      node.forEach((item, idx) => visit(item, `${path}[${idx}]`))
      return
    }

    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      const nextPath = path ? `${path}.${key}` : key

      for (const pattern of ALWAYS_FORBIDDEN_KEY_PATTERNS) {
        if (pattern.test(key)) {
          throw new KaviPrivacyViolationError(
            'forbidden_field_in_context',
            `Forbidden field "${key}" detected in Kavi prompt context at "${nextPath}".`,
          )
        }
      }

      if (LESSON_NOTES_KEY_PATTERN.test(key) && !allowLessonNotes) {
        throw new KaviPrivacyViolationError(
          'forbidden_lesson_notes_in_context',
          `lesson_notes is forbidden for feature "${params.feature}" (${params.routeKind}) at "${nextPath}".`,
        )
      }

      if (STUDENT_NAME_KEY_PATTERN.test(key) && !allowStudentFirstNames && value !== undefined && value !== null) {
        throw new KaviPrivacyViolationError(
          'forbidden_student_name_in_context',
          `Student names are forbidden for feature "${params.feature}" at "${nextPath}".`,
        )
      }

      visit(value, nextPath)
    }
  }

  visit(params.context, '')
}
