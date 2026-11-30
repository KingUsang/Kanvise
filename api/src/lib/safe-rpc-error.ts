const SAFE_RPC_CODES = new Set([
  'NOT_FOUND',
  'NOT_ON_HOMEWORK',
  'HOMEWORK_CLOSED',
  'ALREADY_MARKED',
  'NOTHING_TO_HAND_IN',
  'TOO_MANY_FILES',
  'WRONG_HAND_IN_MODE',
  'NOT_HANDED_IN',
  'MARK_REQUIRED',
  'MARK_OUT_OF_RANGE',
  'TOPIC_NOT_FOUND',
  'QUIZ_NOT_FOUND',
  'QUIZ_LOCKED',
  'QUIZ_INCOMPLETE',
  'QUIZ_NOT_OPEN',
  'NOT_ON_QUIZ',
  'ALREADY_FINISHED',
  'NOT_STARTED',
  'STUDENT_NOT_ON_COURSE',
  'NO_STUDENTS',
  'FEEDBACK_TOO_LONG',
  'CHECK_NOT_FOUND',
  'ATTEMPT_UNAVAILABLE',
  'QUESTION_NOT_FOUND',
  'QUESTIONS_REMAINING',
  'CHECK_LOCKED',
  'QUESTIONS_INCOMPLETE',
  'TOPICS_NOT_ON_COURSE',
  'STUDENTS_NOT_ACTIVE',
])

const SAFE_MESSAGES: Record<string, string> = {
  NOT_FOUND: 'The requested item was not found.',
  NOT_ON_HOMEWORK: 'This homework is not available to you.',
  HOMEWORK_CLOSED: 'This homework is closed.',
  ALREADY_MARKED: 'This hand-in has already been marked.',
  NOTHING_TO_HAND_IN: 'Add an answer or file before handing in.',
  TOO_MANY_FILES: 'Too many files were included.',
  WRONG_HAND_IN_MODE: 'That hand-in format is not allowed for this homework.',
  NOT_HANDED_IN: 'This student has not handed in this homework.',
  MARK_REQUIRED: 'Add a mark or feedback before saving.',
  MARK_OUT_OF_RANGE: 'The mark is outside the allowed range.',
  TOPIC_NOT_FOUND: 'One of the selected topics is not available.',
  QUIZ_NOT_FOUND: 'The quiz was not found.',
  QUIZ_LOCKED: 'This quiz can no longer be edited.',
  QUIZ_INCOMPLETE: 'Complete the quiz before continuing.',
  QUIZ_NOT_OPEN: 'This quiz is not open for attempts.',
  NOT_ON_QUIZ: 'This quiz is not available to you.',
  ALREADY_FINISHED: 'This quiz attempt is already complete.',
  NOT_STARTED: 'Start the quiz before saving an answer.',
  STUDENT_NOT_ON_COURSE: 'One or more selected students are not on this course.',
  NO_STUDENTS: 'Select at least one student.',
  FEEDBACK_TOO_LONG: 'Feedback is too long.',
  CHECK_NOT_FOUND: 'The starting check was not found.',
  ATTEMPT_UNAVAILABLE: 'This starting-check attempt is no longer available.',
  QUESTION_NOT_FOUND: 'That question is not available on this starting check.',
  QUESTIONS_REMAINING: 'Answer every question before finishing.',
  CHECK_LOCKED: 'A sent Starting Check cannot be edited.',
  QUESTIONS_INCOMPLETE: 'Write two questions for each topic before saving.',
  TOPICS_NOT_ON_COURSE: 'One or more topics are not on this course.',
  STUDENTS_NOT_ACTIVE: 'Select active Students in this account.',
}

export function mapSafeRpcError(
  error: unknown,
  fallback: string,
  statuses: Record<string, number> = {},
) {
  const raw = typeof (error as { message?: unknown } | null)?.message === 'string'
    ? (error as { message: string }).message.split('\n', 1)[0].trim()
    : ''
  const code = SAFE_RPC_CODES.has(raw) ? raw : 'DB_ERROR'
  return {
    code,
    error: code === 'DB_ERROR' ? fallback : SAFE_MESSAGES[code],
    status: statuses[code] ?? (code === 'DB_ERROR' ? 503 : 400),
  }
}
