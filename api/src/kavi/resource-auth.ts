import type { SupabaseClient } from '@supabase/supabase-js'
import type { KaviRelatedEntityType } from './contracts'
import type { SupabaseAssessmentsDataSource } from './features/assessments'
import type { SupabaseInsightsDataSource } from './features/insights'
import type { SupabaseLessonsDataSource } from './features/lessons'
import { KaviAccessError, type KaviActor } from './service'

export type KaviRelatedResourceAuthorizer = (params: {
  actor: KaviActor
  relatedType: KaviRelatedEntityType
  relatedId: string
}) => Promise<void>

export interface SupabaseRelatedResourceAuthorizerDeps {
  readonly db: SupabaseClient<any>
  readonly assessmentsDataSource: Pick<SupabaseAssessmentsDataSource, 'authorizeCourseAccess'>
  readonly lessonsDataSource: Pick<SupabaseLessonsDataSource, 'authorizeLessonAccess'>
  readonly insightsDataSource: Pick<SupabaseInsightsDataSource, 'authorizeStudentInsightsAccess'>
}

async function loadCourseIdForEntity(params: {
  db: SupabaseClient<any>
  table: string
  schoolId: string
  id: string
  notFoundMessage: string
  dbErrorMessage: string
}): Promise<string> {
  const { data, error } = await params.db
    .from(params.table)
    .select('id, course_id')
    .eq('school_id', params.schoolId)
    .eq('id', params.id)
    .maybeSingle()

  if (error) {
    throw new Error(`${params.dbErrorMessage} (${error.code ?? 'db_error'})`)
  }
  if (!data || typeof data.course_id !== 'string') {
    throw new KaviAccessError(404, 'NOT_FOUND', params.notFoundMessage)
  }
  return data.course_id
}

export function createSupabaseRelatedResourceAuthorizer(
  deps: SupabaseRelatedResourceAuthorizerDeps,
): KaviRelatedResourceAuthorizer {
  const { db, assessmentsDataSource, lessonsDataSource, insightsDataSource } = deps

  return async ({ actor, relatedType, relatedId }) => {
    switch (relatedType) {
      case 'course':
        await assessmentsDataSource.authorizeCourseAccess(actor, relatedId)
        return

      case 'lesson':
        await lessonsDataSource.authorizeLessonAccess(actor, relatedId)
        return

      case 'starting_check': {
        const courseId = await loadCourseIdForEntity({
          db,
          table: 'starting_checks',
          schoolId: actor.schoolId,
          id: relatedId,
          notFoundMessage: 'Starting check not found.',
          dbErrorMessage: 'Failed to load starting check',
        })
        await assessmentsDataSource.authorizeCourseAccess(actor, courseId)
        return
      }

      case 'submission': {
        const { data: sub, error: subErr } = await db
          .from('submissions')
          .select('id, assignment_id')
          .eq('school_id', actor.schoolId)
          .eq('id', relatedId)
          .maybeSingle()

        if (subErr) {
          throw new Error(`Failed to load submission (${subErr.code ?? 'db_error'})`)
        }
        if (!sub || typeof sub.assignment_id !== 'string') {
          throw new KaviAccessError(404, 'NOT_FOUND', 'Submission not found.')
        }

        const courseId = await loadCourseIdForEntity({
          db,
          table: 'assignments',
          schoolId: actor.schoolId,
          id: sub.assignment_id,
          notFoundMessage: 'Submission not found.',
          dbErrorMessage: 'Failed to load submission assignment',
        })
        await assessmentsDataSource.authorizeCourseAccess(actor, courseId)
        return
      }

      case 'homework': {
        const courseId = await loadCourseIdForEntity({
          db,
          table: 'assignments',
          schoolId: actor.schoolId,
          id: relatedId,
          notFoundMessage: 'Homework not found.',
          dbErrorMessage: 'Failed to load homework',
        })
        await assessmentsDataSource.authorizeCourseAccess(actor, courseId)
        return
      }

      case 'quiz': {
        const courseId = await loadCourseIdForEntity({
          db,
          table: 'quizzes',
          schoolId: actor.schoolId,
          id: relatedId,
          notFoundMessage: 'Quiz not found.',
          dbErrorMessage: 'Failed to load quiz',
        })
        await assessmentsDataSource.authorizeCourseAccess(actor, courseId)
        return
      }

      case 'student':
        await insightsDataSource.authorizeStudentInsightsAccess(actor, relatedId)
        return

      case 'account': {
        if (actor.role === 'tutor' && relatedId !== actor.personId) {
          throw new KaviAccessError(403, 'FORBIDDEN', 'You can only access your own account drafts.')
        }
        if (actor.role === 'admin' && relatedId !== actor.personId && relatedId !== actor.schoolId) {
          throw new KaviAccessError(403, 'FORBIDDEN', 'You can only access your own account drafts.')
        }
        return
      }
    }
  }
}
