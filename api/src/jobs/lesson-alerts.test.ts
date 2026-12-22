import { describe, expect, it, vi } from 'vitest'

vi.mock('../lib/supabase', () => ({ supabase: {} }))

import { runLessonAlertsJob, runLessonNotStarted, runLessonReminders, runStudentWaiting, UPCOMING_PAGE, type AlertLesson, type AlertsDependencies } from './lesson-alerts'

const NOW = new Date('2026-12-01T15:00:00.000Z')
const minutes = (value: number) => new Date(NOW.getTime() + value * 60_000).toISOString()

const lesson = (over: Partial<AlertLesson> = {}): AlertLesson => ({
  id: 'l1', school_id: 'a1', course_id: 'c1', tutor_id: 't1', title: 'Quadratics', scheduled_at: minutes(30), duration_minutes: 60, timezone: 'Africa/Lagos',
  students_managed: true, status: 'scheduled', lesson_started_at: null, ...over,
})

function deps(over: { lessons?: AlertLesson[]; remind24h?: boolean; changedAt?: string; tutorInRoom?: boolean; waiting?: string[] } = {}) {
  const calls = { remind: vi.fn(async () => ({ inAppCreated: 2, failures: [] }) as any), tutorReminder: vi.fn(async () => ({ inAppCreated: 1, failures: [] }) as any), notStarted: vi.fn(async () => ({ inAppCreated: 1, pushSent: 1, failures: [] }) as any), waiting: vi.fn(async () => ({ inAppCreated: 1, failures: [] }) as any) }
  const lessons = over.lessons ?? [lesson()]
  const value: AlertsDependencies = {
    repository: {
      upcoming: async () => lessons,
      notStarted: async () => lessons,
      studentIds: async () => ['s1', 's2'],
      lastChangedAt: async () => over.changedAt ?? minutes(-60 * 24 * 3),
      accountSettings: async () => ({ remind24h: over.remind24h ?? false, timeZone: 'Africa/Lagos' }),
      tutorFirstName: async () => 'Michael',
      courseName: async () => 'Algebra 1',
      tutorInRoom: async () => over.tutorInRoom ?? false,
      waitingFirstNames: async () => over.waiting ?? [],
    },
    remind: calls.remind, tutorReminder: calls.tutorReminder, notStarted: calls.notStarted, waiting: calls.waiting,
    linkFor: async (_lesson, studentId) => `https://app.example/join/lesson/${studentId}`,
    logger: { info: vi.fn(), error: vi.fn() },
  }
  return { value, calls }
}

describe('student reminder (CR-11, NTF-207)', () => {
  it('sends "Your lesson starts in 30 minutes." with the clock time in the lesson zone, with each student their own link', async () => {
    const { value, calls } = deps()
    await runLessonReminders(NOW, value)
    expect(calls.remind).toHaveBeenCalledTimes(1)
    const input = (calls.remind.mock.calls[0] as any[])[0]
    expect(input).toMatchObject({ day: false, studentIds: ['s1', 's2'], tutorFirstName: 'Michael', time: '4:30 PM' })
    expect(input.joinUrlFor('s2')).toBe('https://app.example/join/lesson/s2')
  })
  it('also reminds the assigned tutor at 30 minutes, even when no students are enrolled', async () => {
    const { value, calls } = deps({ lessons: [lesson({ students_managed: false })] })
    value.repository.studentIds = async () => []
    await runLessonReminders(NOW, value)
    expect(calls.tutorReminder).toHaveBeenCalledWith(expect.objectContaining({ id: 'l1', tutorId: 't1', time: '4:30 PM' }))
    expect(calls.remind).not.toHaveBeenCalled()
  })
  it('does not remind a tutor already in the classroom', async () => {
    const { value, calls } = deps({ tutorInRoom: true })
    await runLessonReminders(NOW, value)
    expect(calls.tutorReminder).not.toHaveBeenCalled()
  })
  it('reads every page, so a 24 hour reminder beyond the first 200 lessons is not skipped', async () => {
    const full = Array.from({ length: UPCOMING_PAGE }, (_, index) => lesson({ id: `early-${index}`, scheduled_at: minutes(45) }))
    const late = lesson({ id: 'late', scheduled_at: minutes(23 * 60 + 59) })
    const { value, calls } = deps({ remind24h: true })
    const pages: number[] = []
    value.repository.upcoming = async (_now, _within, page = 0) => { pages.push(page); return page === 0 ? full : [late] }
    await runLessonReminders(NOW, value)
    expect(pages).toEqual([0, 1])
    expect(calls.remind).toHaveBeenCalledTimes(UPCOMING_PAGE + 1)
    expect(calls.remind).toHaveBeenCalledWith(expect.objectContaining({ id: 'late', day: true }))
  })
  it('waits until 30 minutes before the start', async () => {
    const { value, calls } = deps({ lessons: [lesson({ scheduled_at: minutes(45) })] })
    await runLessonReminders(NOW, value)
    expect(calls.remind).not.toHaveBeenCalled()
  })
  it('sends the 24 hour one only when Remind students 24 hours before is on', async () => {
    const far = lesson({ scheduled_at: minutes(23 * 60 + 59) })
    const off = deps({ lessons: [far] })
    await runLessonReminders(NOW, off.value)
    expect(off.calls.remind).not.toHaveBeenCalled()
    const on = deps({ lessons: [far], remind24h: true })
    await runLessonReminders(NOW, on.value)
    expect(on.calls.remind).toHaveBeenCalledWith(expect.objectContaining({ day: true }))
  })
  it('sends nothing for a lesson made or moved less than 30 minutes before its start', async () => {
    const { value, calls } = deps({ lessons: [lesson({ scheduled_at: minutes(20) })], changedAt: minutes(-5) })
    await runLessonReminders(NOW, value)
    expect(calls.remind).not.toHaveBeenCalled()
  })
  it('keeps going when one lesson fails', async () => {
    const { value, calls } = deps({ lessons: [lesson({ id: 'bad' }), lesson({ id: 'good' })] })
    calls.remind.mockRejectedValueOnce(new Error('boom'))
    const result = await runLessonReminders(NOW, value)
    expect(calls.remind).toHaveBeenCalledTimes(2)
    expect(result.failures).toBe(1)
  })
})

describe('not started on time (CR-11, NTF-212)', () => {
  it('tells the tutor, naming who is waiting', async () => {
    const { value, calls } = deps({ lessons: [lesson({ scheduled_at: minutes(-11) })], waiting: ['Casey'] })
    await runLessonNotStarted(NOW, value)
    expect(calls.notStarted).toHaveBeenCalledWith({
      id: 'l1', schoolId: 'a1', tutorId: 't1', title: 'Quadratics', courseName: 'Algebra 1', startsAt: minutes(-11),
      time: '3:49 PM', emailTime: '3:49 PM WAT', waitingFirstNames: ['Casey'],
    })
  })
  it('does nothing when the tutor is already in the classroom', async () => {
    const { value, calls } = deps({ lessons: [lesson({ scheduled_at: minutes(-11) })], tutorInRoom: true })
    await runLessonNotStarted(NOW, value)
    expect(calls.notStarted).not.toHaveBeenCalled()
  })
})

describe('a student is waiting (CR-11, NTF-211)', () => {
  it('alerts at the start time when someone is on the waiting screen', async () => {
    const { value, calls } = deps({ lessons: [lesson({ scheduled_at: minutes(-1) })], waiting: ['Casey'] })
    await runStudentWaiting(NOW, value)
    expect(calls.waiting).toHaveBeenCalledWith(expect.objectContaining({ studentFirstName: 'Casey', tutorId: 't1' }))
  })
  it('says nothing when nobody is waiting', async () => {
    const { value, calls } = deps({ lessons: [lesson({ scheduled_at: minutes(-1) })] })
    await runStudentWaiting(NOW, value)
    expect(calls.waiting).not.toHaveBeenCalled()
  })
  it('the combined job runs all three', async () => {
    const { value } = deps({ lessons: [lesson({ scheduled_at: minutes(-11) })], waiting: ['Casey'] })
    const result = await runLessonAlertsJob(NOW, value)
    expect(result.notStarted.sent).toBe(2)
    expect(result.waiting.sent).toBe(1)
  })
})

describe('lesson not held (NTF-214)', () => {
  it('queues only after the scheduled lesson duration has elapsed', async () => {
    const { value } = deps({ lessons: [lesson({ scheduled_at: minutes(-61), duration_minutes: 60 })] })
    const enqueueException = vi.fn(async () => 'job-1')
    value.repository.notHeld = async () => [lesson({ scheduled_at: minutes(-61), duration_minutes: 60 })]
    value.enqueueException = enqueueException

    await runLessonAlertsJob(NOW, value)

    expect(enqueueException).toHaveBeenCalledWith({ kind: 'lesson_not_held', schoolId: 'a1', lessonId: 'l1' })
  })

  it('does not queue a lesson again once it has a job, so finished jobs are not set back to pending', async () => {
    const { value } = deps()
    const enqueueException = vi.fn(async () => 'job-1')
    value.repository.notHeld = async () => [lesson({ id: 'l1', scheduled_at: minutes(-61) }), lesson({ id: 'l2', scheduled_at: minutes(-90) })]
    value.repository.notHeldAlreadyQueued = async () => new Set(['l1'])
    value.enqueueException = enqueueException

    const result = await runLessonAlertsJob(NOW, value)

    expect(enqueueException).toHaveBeenCalledTimes(1)
    expect(enqueueException).toHaveBeenCalledWith({ kind: 'lesson_not_held', schoolId: 'a1', lessonId: 'l2' })
    expect(result.notHeld.queued).toBe(1)
  })

  it('only asks which lessons are queued for lessons that have ended', async () => {
    const { value } = deps()
    const asked = vi.fn(async () => new Set<string>())
    value.repository.notHeld = async () => [lesson({ id: 'l1', scheduled_at: minutes(-61) }), lesson({ id: 'l2', scheduled_at: minutes(-30) })]
    value.repository.notHeldAlreadyQueued = asked
    value.enqueueException = vi.fn(async () => 'job-1')

    await runLessonAlertsJob(NOW, value)

    expect(asked.mock.calls[0][0].map((row: AlertLesson) => row.id)).toEqual(['l1'])
  })

  it('does not queue a lesson still inside its scheduled duration', async () => {
    const { value } = deps()
    const enqueueException = vi.fn(async () => 'job-1')
    value.repository.notHeld = async () => [lesson({ scheduled_at: minutes(-30), duration_minutes: 60 })]
    value.enqueueException = enqueueException

    await runLessonAlertsJob(NOW, value)

    expect(enqueueException).not.toHaveBeenCalled()
  })
})
