import { describe, expect, it } from 'vitest'
import { isWaitingNow, recordingLine, staffClassroomState, studentClassroomState, type ClassroomLessonRow } from './classroom-state'

const at = (time: string) => new Date(`2026-12-01T${time}:00.000Z`)
const lesson = (over: Partial<ClassroomLessonRow> = {}): ClassroomLessonRow => ({
  status: 'scheduled', scheduled_at: at('16:00').toISOString(), duration_minutes: 60, lesson_started_at: null, ended_at: null,
  ended_automatically_at: null, restart_until: null, recording_decision: null, recording_missing_student_ids: null, ...over,
})

describe('staff pre-entry (CR-01)', () => {
  it('is ready, with the time students can join, before the classroom opens', () => {
    expect(staffClassroomState(lesson(), 15, at('15:00'))).toEqual({ state: 'ready', students_can_join_from: at('15:45').toISOString() })
  })
  it('is ready with no extra line once the classroom is open', () => {
    expect(staffClassroomState(lesson(), 15, at('15:50'))).toEqual({ state: 'ready', students_can_join_from: null })
  })
  it('lets a tutor in at any hour, including past midnight', () => {
    const night = lesson({ scheduled_at: '2026-12-02T23:30:00.000Z', duration_minutes: 120 })
    expect(staffClassroomState(night, 15, new Date('2026-12-03T00:10:00.000Z'))).toEqual({ state: 'ready', students_can_join_from: null })
  })
  it('goes straight in when the lesson is running', () => {
    expect(staffClassroomState(lesson({ status: 'live', lesson_started_at: at('16:01').toISOString() }), 15, at('16:20'))).toEqual({ state: 'running' })
  })
  it('stays ready when the tutor entered without starting', () => {
    expect(staffClassroomState(lesson({ status: 'ready' }), 15, at('16:02')).state).toBe('ready')
  })
  it('offers a restart for 60 minutes after an automatic end only', () => {
    const auto = lesson({ status: 'completed', ended_at: at('16:42').toISOString(), ended_automatically_at: at('16:42').toISOString(), restart_until: at('17:42').toISOString() })
    expect(staffClassroomState(auto, 15, at('17:00'))).toMatchObject({ state: 'ended_automatically', restart_until: at('17:42').toISOString() })
    expect(staffClassroomState(auto, 15, at('17:43')).state).toBe('ended')
    expect(staffClassroomState(lesson({ status: 'completed', ended_at: at('16:42').toISOString() }), 15, at('17:00')).state).toBe('ended')
  })
  it('says cancelled', () => {
    expect(staffClassroomState(lesson({ status: 'cancelled' }), 15, at('16:00'))).toEqual({ state: 'cancelled' })
  })
})

describe('student waiting (CR-02)', () => {
  it('shows when the classroom opens before it does', () => {
    expect(studentClassroomState(lesson(), 15, at('15:00'))).toEqual({ state: 'opens_later', starts_at: at('16:00').toISOString(), opens_at: at('15:45').toISOString() })
  })
  it('waits once the classroom is open and the tutor has not started', () => {
    expect(studentClassroomState(lesson(), 15, at('15:50'))).toEqual({ state: 'waiting', running_late: false })
  })
  it('says the tutor is running late 10 minutes after the start time, not before', () => {
    expect(studentClassroomState(lesson(), 15, at('16:09'))).toEqual({ state: 'waiting', running_late: false })
    expect(studentClassroomState(lesson(), 15, at('16:10'))).toEqual({ state: 'waiting', running_late: true })
  })
  it('goes straight in once the tutor started, even hours late', () => {
    expect(studentClassroomState(lesson({ status: 'live', lesson_started_at: at('20:00').toISOString() }), 15, at('20:01'))).toEqual({ state: 'go_in' })
  })
  it('does not let a student in while the tutor has only entered', () => {
    expect(studentClassroomState(lesson({ status: 'ready' }), 15, at('16:01')).state).toBe('waiting')
  })
  it('waits while a restarted lesson opens its room again', () => {
    expect(studentClassroomState(lesson({ status: 'scheduled', lesson_started_at: at('16:00').toISOString() }), 15, at('17:00'))).toEqual({ state: 'waiting', running_late: false })
  })
  it('says ended and cancelled', () => {
    expect(studentClassroomState(lesson({ status: 'completed' }), 15, at('18:00')).state).toBe('ended')
    expect(studentClassroomState(lesson({ status: 'cancelled' }), 15, at('16:00')).state).toBe('cancelled')
  })
  it('counts a student as waiting only while they keep checking in', () => {
    expect(isWaitingNow(at('16:00').toISOString(), new Date(at('16:00').getTime() + 20_000))).toBe(true)
    expect(isWaitingNow(at('16:00').toISOString(), new Date(at('16:00').getTime() + 40_000))).toBe(false)
    expect(isWaitingNow(null, at('16:00'))).toBe(false)
  })
})

describe('recording line (CR-01)', () => {
  it('writes each case', () => {
    expect(recordingLine('recorded', [])).toMatchObject({ decision: 'recorded', message: 'This lesson will be recorded.' })
    expect(recordingLine('consent_missing', ['Casey']).message).toBe("This lesson won't be recorded: Casey hasn't consented.")
    expect(recordingLine('consent_missing', ['Casey', 'Sam']).message).toBe("This lesson won't be recorded: Casey and Sam haven't consented.")
    expect(recordingLine('recording_off', [])).toMatchObject({ message: null })
  })
})
