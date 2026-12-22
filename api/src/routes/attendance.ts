import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { filterActiveLearnerIds } from '../lib/student-course-access'
import {
  jwtVerificationMiddleware,
  profileResolutionMiddleware,
  accountContextMiddleware,
  requireRole,
} from '../middleware/auth'
import { accountUserProjection } from '../middleware/account-projection'
import type { AppVariables } from '../types'
import {
  DELETED_STUDENT_NAME,
  STUDENT_STAY_COLUMNS,
  attendancePairKey,
  isAnonymisedAttendance,
  summariseStudentEvents,
  studentStays,
  uniqueAttendancePairCount,
} from '../domain/attendance'

export const attendanceRouter = new Hono<{ Variables: AppVariables }>()

attendanceRouter.use('*', jwtVerificationMiddleware)
attendanceRouter.use('*', profileResolutionMiddleware)
attendanceRouter.use('*', accountContextMiddleware, accountUserProjection)
attendanceRouter.use('*', requireRole('admin', 'tutor'))

// Strict runtime contract for both report endpoints (DEV-ATD-004).
const dateFilterSchema = z.string().max(40)
  .regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})?)?$/)
  .refine((value) => Number.isFinite(Date.parse(value)))
const attendanceQuerySchema = z.object({
  programme_id: z.string().uuid().optional(),
  class_id: z.string().uuid().optional(),
  start_date: dateFilterSchema.optional(),
  end_date: dateFilterSchema.optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).refine((q) => !q.start_date || !q.end_date || Date.parse(q.start_date) <= Date.parse(q.end_date))
const INVALID_QUERY = { error: 'Invalid attendance filters', code: 'VALIDATION_ERROR' } as const
const ATTENDANCE_UNAVAILABLE = { error: 'Attendance data is temporarily unavailable', code: 'ATTENDANCE_UNAVAILABLE' } as const

function parseAttendanceQuery(c: { req: { query: () => Record<string, string> } }) {
  const raw: Record<string, string> = {}
  for (const [key, value] of Object.entries(c.req.query())) if (value !== '') raw[key] = value
  return attendanceQuerySchema.safeParse(raw)
}

// A Programme filter covers Subjects attached directly and through its
// Sub-programmes (DEV-ATD-009). Returns null when a lookup fails.
// The IDs go into a query-string IN filter, so the list is capped well below
// proxy URL limits; a larger Programme is rejected rather than truncated.
const MAX_PROGRAMME_FILTER_COURSES = 150

async function courseIdsForProgramme(schoolId: string, programmeId: string): Promise<string[] | null> {
  const { data: subs, error: subsError } = await supabase
    .from('sub_programmes').select('id').eq('school_id', schoolId).eq('programme_id', programmeId).limit(1000)
  if (subsError) return null
  const subIds = (subs || []).map((row) => row.id)
  let query = supabase.from('courses').select('id').eq('school_id', schoolId)
  query = subIds.length > 0
    ? query.or(`programme_id.eq.${programmeId},sub_programme_id.in.(${subIds.join(',')})`)
    : query.eq('programme_id', programmeId)
  const { data, error } = await query.limit(MAX_PROGRAMME_FILTER_COURSES + 1)
  if (error) return null
  if ((data || []).length > MAX_PROGRAMME_FILTER_COURSES) return null
  return (data || []).map((row) => row.id)
}

// Subject hierarchy with each Subject's effective Programme, so enrolments at
// Programme level also reach Subjects nested under a Sub-programme (DEV-ATD-010).
async function loadCourseHierarchy(courseIds: string[]) {
  const { data: courses, error } = await supabase
    .from('courses').select('id, sub_programme_id, programme_id').in('id', courseIds)
  if (error) return null
  const subIds = [...new Set((courses || []).map((row) => row.sub_programme_id).filter(Boolean))] as string[]
  const parentBySub = new Map<string, string | null>()
  if (subIds.length > 0) {
    const { data: subs, error: subsError } = await supabase
      .from('sub_programmes').select('id, programme_id').in('id', subIds)
    if (subsError) return null
    for (const sub of subs || []) parentBySub.set(sub.id, sub.programme_id)
  }
  return (courses || []).map((row) => ({
    id: row.id,
    sub_programme_id: row.sub_programme_id,
    programme_id: row.programme_id,
    effective_programme_id: row.programme_id || (row.sub_programme_id ? parentBySub.get(row.sub_programme_id) ?? null : null),
  }))
}

const configuredRiskThreshold = Number(process.env.ATTENDANCE_RISK_THRESHOLD_PERCENT || 70)
const riskThreshold = Number.isFinite(configuredRiskThreshold)
  ? Math.min(100, Math.max(0, configuredRiskThreshold))
  : 70

type ExpectedRow = { student_id: string; course_id: string | null; sub_programme_id: string | null; programme_id: string | null; lesson_id?: string; user_profiles?: unknown }

/**
 * A one-off lesson has no course, so its students are the ones seated on it,
 * not a course's enrolments. Rows are shaped like enrolments, keyed by lesson.
 */
async function oneOffSeatRows(schoolId: string, classes: Array<{ id: string; course_id: string | null; students_managed?: boolean | null }>, withProfiles: boolean): Promise<ExpectedRow[] | null> {
  const ids = classes.filter((lc) => !lc.course_id && lc.students_managed).map((lc) => lc.id)
  if (!ids.length) return []
  const { data, error } = await supabase.from('lesson_students').select('lesson_id, student_id')
    .eq('school_id', schoolId).in('lesson_id', ids).is('removed_at', null)
  if (error) return null
  const seats = (data || []) as Array<{ lesson_id: string; student_id: string }>
  const names = new Map<string, unknown>()
  if (withProfiles && seats.length) {
    const profiles = await supabase.from('user_profiles').select('id, first_name, last_name').in('id', [...new Set(seats.map((seat) => seat.student_id))])
    if (profiles.error) return null
    for (const profile of (profiles.data || []) as Array<{ id: string; first_name: string | null; last_name: string | null }>) names.set(profile.id, profile)
  }
  return seats.map((seat) => ({
    student_id: seat.student_id, course_id: null, sub_programme_id: null, programme_id: null, lesson_id: seat.lesson_id,
    ...(withProfiles ? { user_profiles: names.get(seat.student_id) ?? null } : {}),
  }))
}

/** Whether a student row is expected at a lesson: a one-off by its seats, a course lesson by enrolment. */
function expectedAt(row: ExpectedRow, lc: { id: string; course_id: string | null }, courseInfo: { sub_programme_id?: string | null; effective_programme_id?: string | null } | undefined) {
  if (!lc.course_id) return row.lesson_id === lc.id
  if (row.lesson_id) return false
  return row.course_id === lc.course_id
    || Boolean(courseInfo?.sub_programme_id && row.sub_programme_id === courseInfo.sub_programme_id)
    || Boolean(courseInfo?.effective_programme_id && row.programme_id === courseInfo.effective_programme_id)
}

// ── GET /attendance/metrics ────────────────────────────────────────────────
attendanceRouter.get('/metrics', async (c) => {
  const user = c.get('user')
  const schoolId = user.school_id
  const role = user.role
  
  const parsedQuery = parseAttendanceQuery(c)
  if (!parsedQuery.success) return c.json(INVALID_QUERY, 400)
  const { programme_id: programmeId, class_id: classId, start_date: startDate, end_date: endDate } = parsedQuery.data

  if (!schoolId) {
    return c.json({ error: 'User does not belong to a school' }, 400)
  }

  // 1. Fetch relevant live_classes
  let classesQuery = supabase
    .from('live_classes')
    .select('id, course_id, students_managed, status, scheduled_at, courses!live_classes_course_id_fkey(id, name)')
    .eq('school_id', schoolId)
    .eq('status', 'completed')

  if (role !== 'admin') {
     classesQuery = classesQuery.eq('tutor_id', user.id)
  }
  
  if (programmeId) {
     const pCourseIds = await courseIdsForProgramme(schoolId, programmeId)
     if (!pCourseIds) return c.json(ATTENDANCE_UNAVAILABLE, 500)
     if (pCourseIds.length === 0) return c.json({ data: { average_attendance: 0, total_sessions: 0, at_risk_students: 0, risk_threshold: riskThreshold } })
     classesQuery = classesQuery.in('course_id', pCourseIds)
  }
  
  if (classId) classesQuery = classesQuery.eq('id', classId)
  if (startDate) classesQuery = classesQuery.gte('scheduled_at', startDate)
  if (endDate) classesQuery = classesQuery.lte('scheduled_at', endDate)

  const { data: liveClasses, error: classesError } = await classesQuery
  
  if (classesError) return c.json(ATTENDANCE_UNAVAILABLE, 500)
  
  const totalSessions = liveClasses ? liveClasses.length : 0

  if (totalSessions === 0) {
     return c.json({ data: { average_attendance: 0, total_sessions: 0, at_risk_students: 0, risk_threshold: riskThreshold } })
  }

  const classIds = liveClasses!.map(c => c.id)
  const courseIds = [...new Set(liveClasses!.flatMap(c => c.course_id ? [c.course_id] : []))]

  // 2. Fetch expected students (enrolments) considering hierarchy
  const coursesData = await loadCourseHierarchy(courseIds)
  if (!coursesData) return c.json(ATTENDANCE_UNAVAILABLE, 500)

  const subProgrammeIds = [...new Set(coursesData.map(c => c.sub_programme_id).filter(Boolean))]
  const programmeIds = [...new Set(coursesData.map(c => c.effective_programme_id).filter(Boolean))]

  // Fetch enrolments optimally using the database (PostgREST OR syntax without quotes)
  let enrolmentsQuery = supabase
    .from('enrolments')
    .select('student_id, course_id, sub_programme_id, programme_id')
    .eq('school_id', schoolId)

  const orConditions = []
  if (courseIds.length > 0) orConditions.push(`course_id.in.(${courseIds.join(',')})`)
  if (subProgrammeIds.length > 0) orConditions.push(`sub_programme_id.in.(${subProgrammeIds.join(',')})`)
  if (programmeIds.length > 0) orConditions.push(`programme_id.in.(${programmeIds.join(',')})`)

  if (orConditions.length > 0) {
     enrolmentsQuery = enrolmentsQuery.or(orConditions.join(','))
  } else {
     enrolmentsQuery = enrolmentsQuery.eq('id', '00000000-0000-0000-0000-000000000000') // prevent fetching all
  }

  const { data: allEnrolments, error: enrolmentsError } = await enrolmentsQuery
    
  if (enrolmentsError) return c.json(ATTENDANCE_UNAVAILABLE, 500)
  const seats = await oneOffSeatRows(schoolId, liveClasses!, false)
  if (!seats) return c.json(ATTENDANCE_UNAVAILABLE, 500)
  // Revoked or inactive Learners are not part of the expected roster (DEV-ATD-006).
  let enrolments = allEnrolments
  try {
    const expected: ExpectedRow[] = [...((allEnrolments || []) as ExpectedRow[]), ...seats]
    const activeIds = new Set(await filterActiveLearnerIds(schoolId, expected.map(e => e.student_id)))
    enrolments = expected.filter(e => activeIds.has(e.student_id)) as typeof enrolments
  } catch (membershipError) {
    console.error('attendance.membership_lookup_failed', membershipError instanceof Error ? membershipError.name : 'unknown')
    return c.json(ATTENDANCE_UNAVAILABLE, 500)
  }

  // 3. Fetch actual attendance records
  const { data: stayRows, error: recordsError } = await supabase
    .from('lesson_presence')
    .select(STUDENT_STAY_COLUMNS)
    .eq('school_id', schoolId)
    .eq('role', 'student')
    .in('lesson_id', classIds)
  if (recordsError) return c.json(ATTENDANCE_UNAVAILABLE, 500)
  const records = studentStays(stayRows as any)

  // Calculate Metrics
  let totalExpectedAttendees = 0
  // Rows of a deleted student stay in the totals but never count for a person
  // who is enrolled again later.
  const attendedClassPairs = new Set(
    (records || []).filter(record => !isAnonymisedAttendance(record)).map(attendancePairKey),
  )
  const totalActualAttendees = uniqueAttendancePairCount(records || [])

  liveClasses!.forEach(lc => {
     const courseInfo = coursesData?.find(c => c.id === lc.course_id)
     const courseEnrolments = enrolments?.filter(e => expectedAt(e as ExpectedRow, lc, courseInfo)) || []
     
     // Deduplicate students (in case they enrolled multiple ways)
     const uniqueStudents = new Set(courseEnrolments.map(e => e.student_id))
     totalExpectedAttendees += uniqueStudents.size
  })

  let averageAttendance = 0
  if (totalExpectedAttendees > 0) {
      averageAttendance = Math.round((totalActualAttendees / totalExpectedAttendees) * 100)
  }

  let atRiskCount = 0
  if (enrolments && enrolments.length > 0) {
      const studentIds = [...new Set(enrolments.map(e => e.student_id))]
      for (const sId of studentIds) {
          const expectedClassesCount = liveClasses!.filter(lc => {
              const courseInfo = coursesData?.find(c => c.id === lc.course_id)
              return enrolments.some(e => e.student_id === sId && expectedAt(e as ExpectedRow, lc, courseInfo))
          }).length
          
          if (expectedClassesCount > 0) {
              const attendedClassesCount = liveClasses!.filter(liveClass =>
                attendedClassPairs.has(`${liveClass.id}:${sId}`),
              ).length
              const rate = (attendedClassesCount / expectedClassesCount) * 100
              if (rate < riskThreshold) atRiskCount++
          }
      }
  }

  return c.json({
      data: {
          average_attendance: Math.min(100, averageAttendance),
          total_sessions: totalSessions,
          at_risk_students: atRiskCount,
          risk_threshold: riskThreshold,
      }
  })
})

// ── GET /attendance/records ────────────────────────────────────────────────
attendanceRouter.get('/records', async (c) => {
  const user = c.get('user')
  const schoolId = user.school_id
  const role = user.role
  
  const parsedQuery = parseAttendanceQuery(c)
  if (!parsedQuery.success) return c.json(INVALID_QUERY, 400)
  const { programme_id: programmeId, class_id: classId, start_date: startDate, end_date: endDate, page, limit } = parsedQuery.data

  if (!schoolId) {
    return c.json({ error: 'User does not belong to a school' }, 400)
  }

  // 1. Fetch relevant live_classes (limited to 50 most recent to avoid massive memory processing)
  let classesQuery = supabase
    .from('live_classes')
    .select('id, course_id, students_managed, status, scheduled_at, title, courses!live_classes_course_id_fkey(id, name, programmes!courses_programme_id_fkey(name))')
    .eq('school_id', schoolId)
    .eq('status', 'completed')
    .order('scheduled_at', { ascending: false })
    .limit(50)

  if (role !== 'admin') {
     classesQuery = classesQuery.eq('tutor_id', user.id)
  }
  
  if (programmeId) {
     const pCourseIds = await courseIdsForProgramme(schoolId, programmeId)
     if (!pCourseIds) return c.json(ATTENDANCE_UNAVAILABLE, 500)
     if (pCourseIds.length === 0) return c.json({ data: [], meta: { total: 0, page, limit, total_pages: 0 } })
     classesQuery = classesQuery.in('course_id', pCourseIds)
  }

  if (classId) classesQuery = classesQuery.eq('id', classId)
  if (startDate) classesQuery = classesQuery.gte('scheduled_at', startDate)
  if (endDate) classesQuery = classesQuery.lte('scheduled_at', endDate)

  const { data: liveClasses, error: classesError } = await classesQuery
  
  if (classesError) return c.json(ATTENDANCE_UNAVAILABLE, 500)
  if (!liveClasses || liveClasses.length === 0) return c.json({ data: [], meta: { total: 0, page, limit } })

  const classIds = liveClasses.map(c => c.id)
  const courseIds = [...new Set(liveClasses.flatMap(c => c.course_id ? [c.course_id] : []))]

  // 2. Fetch expected students (enrolments) considering hierarchy
  const coursesData = await loadCourseHierarchy(courseIds)
  if (!coursesData) return c.json(ATTENDANCE_UNAVAILABLE, 500)

  const subProgrammeIds = [...new Set(coursesData.map(c => c.sub_programme_id).filter(Boolean))]
  const programmeIds = [...new Set(coursesData.map(c => c.effective_programme_id).filter(Boolean))]

  // Fetch enrolments optimally using the database (PostgREST OR syntax without quotes)
  let enrolmentsQuery = supabase
    .from('enrolments')
    .select('student_id, course_id, sub_programme_id, programme_id, user_profiles!enrolments_student_id_fkey(first_name, last_name)')
    .eq('school_id', schoolId)

  const orConditions = []
  if (courseIds.length > 0) orConditions.push(`course_id.in.(${courseIds.join(',')})`)
  if (subProgrammeIds.length > 0) orConditions.push(`sub_programme_id.in.(${subProgrammeIds.join(',')})`)
  if (programmeIds.length > 0) orConditions.push(`programme_id.in.(${programmeIds.join(',')})`)

  if (orConditions.length > 0) {
     enrolmentsQuery = enrolmentsQuery.or(orConditions.join(','))
  } else {
     enrolmentsQuery = enrolmentsQuery.eq('id', '00000000-0000-0000-0000-000000000000') // prevent fetching all
  }

  const { data: allEnrolments, error: enrolmentsError } = await enrolmentsQuery
    
  if (enrolmentsError) return c.json(ATTENDANCE_UNAVAILABLE, 500)
  const seats = await oneOffSeatRows(schoolId, liveClasses, true)
  if (!seats) return c.json(ATTENDANCE_UNAVAILABLE, 500)
  // Revoked or inactive Learners are not part of the expected roster (DEV-ATD-006).
  let enrolments = allEnrolments
  try {
    const expected: ExpectedRow[] = [...((allEnrolments || []) as ExpectedRow[]), ...seats]
    const activeIds = new Set(await filterActiveLearnerIds(schoolId, expected.map(e => e.student_id)))
    enrolments = expected.filter(e => activeIds.has(e.student_id)) as typeof enrolments
  } catch (membershipError) {
    console.error('attendance.membership_lookup_failed', membershipError instanceof Error ? membershipError.name : 'unknown')
    return c.json(ATTENDANCE_UNAVAILABLE, 500)
  }
    
  // 3. Fetch actual attendance
  const { data: stayRows, error: recordsError } = await supabase
    .from('lesson_presence')
    .select(STUDENT_STAY_COLUMNS)
    .eq('school_id', schoolId)
    .eq('role', 'student')
    .in('lesson_id', classIds)
  if (recordsError) return c.json(ATTENDANCE_UNAVAILABLE, 500)
  const records = studentStays(stayRows as any)

  // 4. Build complete roster (Attendees + Absentees)
  let roster = []

  for (const lc of liveClasses) {
      const courseInfo = coursesData?.find(c => c.id === lc.course_id)
      const classEnrolments = enrolments?.filter(e => expectedAt(e as ExpectedRow, lc, courseInfo)) || []
      const classRecords = records?.filter(r => r.live_class_id === lc.id) || []
      // Rows of a deleted student are shown as "Deleted student" below and are
      // never matched to a person who is enrolled now.
      const personRecords = classRecords.filter(r => !isAnonymisedAttendance(r))
      
      // Deduplicate enrolments to prevent rendering a student twice if they enrolled in both course and programme
      const uniqueStudentIds = new Set()
      
      const courseObj = lc.courses as any
      const courseName = courseObj?.name || (!lc.course_id && lc.students_managed ? 'One lesson' : 'Unknown Subject')
      const programmeName = courseObj?.programmes?.name || ''
      
      for (const enr of classEnrolments) {
          if (uniqueStudentIds.has(enr.student_id)) continue;
          uniqueStudentIds.add(enr.student_id);

          const studentProfile = enr.user_profiles as any
          const studentRecords = personRecords.filter(r => r.student_id === enr.student_id)
          const attendanceSummary = summariseStudentEvents(studentRecords)
          const record = attendanceSummary?.earliest
          
          let status = 'Absent'
          let durationStr = '--'
          let joinedStr = '--:--'
          
          if (record) {
              const scheduledAtTime = new Date(lc.scheduled_at).getTime()
              const joinedAtTime = new Date(record.joined_at).getTime()
              
              // If joined more than 15 mins after schedule, mark as Late
              const diffMins = (joinedAtTime - scheduledAtTime) / (1000 * 60)
              status = diffMins > 15 ? 'Late' : 'Present'
              
              // Format joined time (e.g. 09:15 AM)
              joinedStr = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit' }).format(new Date(record.joined_at))
              
              const totalDurationSeconds = attendanceSummary?.totalDurationSeconds || 0
              if (totalDurationSeconds) {
                  const hrs = Math.floor(totalDurationSeconds / 3600)
                  const mins = Math.floor((totalDurationSeconds % 3600) / 60)
                  if (hrs > 0) {
                      durationStr = `${hrs}h ${mins}m`
                  } else {
                      durationStr = `${mins}m`
                  }
              }
          }
          
          roster.push({
              id: record?.id || `${lc.id}-${enr.student_id}`,
              student_id: enr.student_id,
              student_name: `${studentProfile?.first_name || ''} ${studentProfile?.last_name || ''}`.trim(),
              avatar_url: null,
              course_name: courseName,
              programme_name: programmeName,
              class_title: lc.title,
              scheduled_at: lc.scheduled_at,
              join_time: joinedStr,
              duration: durationStr,
              status: status
          })
      }

      // Students whose data was deleted from this account: same row, no name,
      // and no person id. The record id stands in so the list can key its rows.
      const deletedByStudent = new Map<string, typeof classRecords>()
      for (const record of classRecords) {
          if (!isAnonymisedAttendance(record)) continue
          deletedByStudent.set(record.student_id, [...(deletedByStudent.get(record.student_id) || []), record])
      }
      for (const deletedRecords of deletedByStudent.values()) {
          const deletedSummary = summariseStudentEvents(deletedRecords)
          if (!deletedSummary) continue
          const deletedJoinedAt = new Date(deletedSummary.earliest.joined_at)
          const deletedMins = (deletedJoinedAt.getTime() - new Date(lc.scheduled_at).getTime()) / (1000 * 60)
          const deletedSeconds = deletedSummary.totalDurationSeconds
          roster.push({
              id: deletedSummary.earliest.id,
              student_id: deletedSummary.earliest.id,
              student_name: DELETED_STUDENT_NAME,
              avatar_url: null,
              course_name: courseName,
              programme_name: programmeName,
              class_title: lc.title,
              scheduled_at: lc.scheduled_at,
              join_time: new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit' }).format(deletedJoinedAt),
              duration: deletedSeconds
                  ? (deletedSeconds >= 3600 ? `${Math.floor(deletedSeconds / 3600)}h ${Math.floor((deletedSeconds % 3600) / 60)}m` : `${Math.floor(deletedSeconds / 60)}m`)
                  : '--',
              status: deletedMins > 15 ? 'Late' : 'Present'
          })
      }
  }

  // 5. Sort roster (most recent class first, then Absentees at bottom? No, just alphabetical by name or scheduled time)
  roster.sort((a, b) => new Date(b.scheduled_at).getTime() - new Date(a.scheduled_at).getTime())

  // 6. Paginate
  const startIndex = (page - 1) * limit
  const endIndex = page * limit
  const paginatedRoster = roster.slice(startIndex, endIndex)

  return c.json({
      data: paginatedRoster,
      meta: {
          total: roster.length,
          page,
          limit,
          total_pages: Math.ceil(roster.length / limit)
      }
  })
})
