import { describe, expect, it } from 'vitest'
import { buildAttendance, missingConsentLine, peopleLine, type AttendanceInput } from './attendance-rules'

const at = (time: string) => `2026-12-01T${time}:00.000Z`
const lesson = { started_at: at('16:00'), ended_at: at('17:00'), now: new Date(at('18:00')) }
const casey = { id: 'casey', name: 'Casey', added_at: at('09:00'), removed_at: null }
const sam = { id: 'sam', name: 'Sam', added_at: at('09:00'), removed_at: null }

function input(over: Partial<AttendanceInput> = {}): AttendanceInput {
  return {
    lesson,
    tutor: { id: 'michael', name: 'Michael' },
    tutorSessions: [{ joined_at: at('15:58'), left_at: at('17:00') }],
    admins: [],
    students: [casey, sam],
    studentSessions: new Map(),
    ...over,
  }
}

const row = (rows: ReturnType<typeof buildAttendance>, id: string) => rows.find((item) => item.person_id === id)!

describe('attendance rules', () => {
  it('Attended: joined and none of the other statuses applies', () => {
    const rows = buildAttendance(input({ studentSessions: new Map([['casey', [{ joined_at: at('16:02'), left_at: at('17:00') }]]]) }))
    expect(row(rows, 'casey')).toMatchObject({ status: 'attended', late: false, left_early: false, seconds_connected: 58 * 60 })
  })

  it('Late: first joined more than 10 minutes after the lesson started, not at exactly 10', () => {
    const exactly = buildAttendance(input({ studentSessions: new Map([['casey', [{ joined_at: at('16:10'), left_at: at('17:00') }]]]) }))
    expect(row(exactly, 'casey').status).toBe('attended')
    const later = buildAttendance(input({ studentSessions: new Map([['casey', [{ joined_at: at('16:11'), left_at: at('17:00') }]]]) }))
    expect(row(later, 'casey')).toMatchObject({ status: 'late', late: true })
  })

  it('measures Late from the pressed Start, not the scheduled time', () => {
    const rows = buildAttendance(input({
      lesson: { started_at: at('20:00'), ended_at: at('21:00'), now: new Date(at('22:00')) },
      studentSessions: new Map([['casey', [{ joined_at: at('20:05'), left_at: at('21:00') }]]]),
    }))
    expect(row(rows, 'casey').status).toBe('attended')
  })

  it('Left early: last left more than 10 minutes before the end and did not come back', () => {
    const left = buildAttendance(input({ studentSessions: new Map([['casey', [{ joined_at: at('16:01'), left_at: at('16:40') }]]]) }))
    expect(row(left, 'casey')).toMatchObject({ status: 'left_early', left_early: true })
    const back = buildAttendance(input({ studentSessions: new Map([['casey', [{ joined_at: at('16:01'), left_at: at('16:40') }, { joined_at: at('16:45'), left_at: at('17:00') }]]]) }))
    expect(row(back, 'casey')).toMatchObject({ status: 'attended', rejoin_count: 1 })
  })

  it('Late and Left early can both apply; the chip shows Late first', () => {
    const rows = buildAttendance(input({ studentSessions: new Map([['casey', [{ joined_at: at('16:20'), left_at: at('16:30') }]]]) }))
    expect(row(rows, 'casey')).toMatchObject({ status: 'late', late: true, left_early: true })
  })

  it('adds up time connected over several joins and counts rejoins', () => {
    const rows = buildAttendance(input({ studentSessions: new Map([['casey', [
      { joined_at: at('16:01'), left_at: at('16:11') }, { joined_at: at('16:20'), left_at: at('16:30') }, { joined_at: at('16:40'), left_at: at('17:00') },
    ]]]) }))
    expect(row(rows, 'casey')).toMatchObject({ seconds_connected: 40 * 60, rejoin_count: 2, first_joined_at: at('16:01'), last_left_at: at('17:00') })
  })

  it('Missed: on the lesson and never joined, set when it ends; in progress before', () => {
    expect(row(buildAttendance(input()), 'sam').status).toBe('missed')
    const running = buildAttendance(input({ lesson: { started_at: at('16:00'), ended_at: null, now: new Date(at('16:30')) } }))
    expect(row(running, 'sam').status).toBe('in_progress')
  })

  it('a student added after the lesson ended has no attendance, and a removed student with no join is left out', () => {
    const rows = buildAttendance(input({ students: [casey, { ...sam, added_at: at('17:30') }, { id: 'lee', name: 'Lee', added_at: at('09:00'), removed_at: at('12:00') }] }))
    expect(rows.map((item) => item.person_id)).toEqual(['michael', 'casey'])
  })

  it('a student who joined and was then removed keeps their row', () => {
    const rows = buildAttendance(input({ students: [{ ...casey, removed_at: at('17:30') }], studentSessions: new Map([['casey', [{ joined_at: at('16:01'), left_at: at('17:00') }]]]) }))
    expect(row(rows, 'casey').status).toBe('attended')
  })

  it('Tutor didn\'t join when an admin led and the tutor never came; the admin row stays below', () => {
    const rows = buildAttendance(input({
      tutorSessions: [],
      admins: [{ id: 'chidi', name: 'Chidi Okafor', role: 'admin_lead', sessions: [{ joined_at: at('16:00'), left_at: at('17:00') }] }],
    }))
    expect(rows.map((item) => [item.role, item.status])).toEqual([['tutor', 'tutor_didnt_join'], ['admin_lead', 'attended'], ['student', 'missed'], ['student', 'missed']])
    expect(peopleLine(rows)).toEqual({ kind: 'tutor_didnt_join' })
  })

  it('an admin is only ever Attended, even when late', () => {
    const rows = buildAttendance(input({ admins: [{ id: 'chidi', name: 'Chidi', role: 'admin_watch', sessions: [{ joined_at: at('16:45'), left_at: at('16:50') }] }] }))
    expect(rows.find((item) => item.person_id === 'chidi')).toMatchObject({ role: 'admin_watch', status: 'attended', late: false, left_early: false })
  })

  it('the tutor can be Late or Left early like anyone else', () => {
    const rows = buildAttendance(input({ tutorSessions: [{ joined_at: at('16:15'), left_at: at('17:00') }] }))
    expect(rows[0]).toMatchObject({ role: 'tutor', status: 'late' })
  })

  it('orders tutor, admins, students A to Z, then deleted students', () => {
    const rows = buildAttendance(input({
      students: [sam, casey],
      admins: [{ id: 'chidi', name: 'Chidi', role: 'admin_watch', sessions: [{ joined_at: at('16:00'), left_at: at('17:00') }] }],
      erased: [[{ joined_at: at('16:00'), left_at: at('17:00') }]],
    }))
    expect(rows.map((item) => item.name)).toEqual(['Michael', 'Chidi', 'Casey', 'Sam', null])
    expect(rows[rows.length - 1]).toMatchObject({ deleted: true, role: 'student', status: 'attended' })
  })

  it('counts an open session up to the end of the lesson, or up to now while it runs', () => {
    const ended = buildAttendance(input({ studentSessions: new Map([['casey', [{ joined_at: at('16:30'), left_at: null }]]]) }))
    expect(row(ended, 'casey').seconds_connected).toBe(30 * 60)
    const running = buildAttendance(input({ lesson: { started_at: at('16:00'), ended_at: null, now: new Date(at('16:45')) }, studentSessions: new Map([['casey', [{ joined_at: at('16:30'), left_at: null }]]]) }))
    expect(row(running, 'casey')).toMatchObject({ seconds_connected: 15 * 60, left_early: false })
  })

  it('writes the people line', () => {
    const joined = buildAttendance(input({ studentSessions: new Map([['casey', [{ joined_at: at('16:01'), left_at: at('17:00') }]], ['sam', [{ joined_at: at('16:01'), left_at: at('17:00') }]]]) }))
    expect(peopleLine(joined)).toEqual({ kind: 'all_joined', count: 2 })
    expect(peopleLine(buildAttendance(input()))).toEqual({ kind: 'students_missed', count: 2 })
  })

  it('writes the missing consent line', () => {
    expect(missingConsentLine([])).toBeNull()
    expect(missingConsentLine(['Casey'])).toBe("Casey hasn't consented.")
    expect(missingConsentLine(['Casey', 'Ada'])).toBe("Casey and Ada haven't consented.")
    expect(missingConsentLine(['Casey', 'Ada', 'Sam'])).toBe("Casey, Ada and Sam haven't consented.")
  })
})
