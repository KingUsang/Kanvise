import { deliverNotification, type NotificationDependencies } from '../notifications/service'
import type { KaviFeature } from './contracts'

export interface NotifyKaviDraftReadyInput {
  readonly schoolId: string
  readonly recipientPersonId: string
  readonly feature: Extract<KaviFeature, 'course_plan' | 'summary_from_recording'>
  readonly relatedId: string
  /** Course name for `course_plan`, or student/lesson label for `summary_from_recording` */
  readonly targetLabel: string
}

function cleanLabel(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  return cleaned || fallback
}

/**
 * Dispatches NTF-305 ("Kavi's draft is ready" / "Kavi's plan is ready") to the
 * tutor only, through the canonical `deliverNotification` service (`18 NTF-305`,
 * Standard 08 / INT-007).
 *
 * Privacy invariant: never called for students, and never carries lesson_notes
 * or student_notes.
 */
export async function notifyKaviDraftReady(
  input: NotifyKaviDraftReadyInput,
  deps?: NotificationDependencies,
) {
  if (input.feature === 'course_plan') {
    const courseTitle = cleanLabel(input.targetLabel, 'your course')
    const title = "Kavi's plan is ready"
    const body = `Kavi drafted a plan for ${courseTitle}. Review it before you use it.`
    return deliverNotification(
      {
        schoolId: input.schoolId,
        event: 'kavi_draft_ready',
        recipients: { recipientIds: [input.recipientPersonId] },
        title,
        body,
        relatedEntityType: 'course',
        relatedEntityId: input.relatedId,
        push: {
          body,
          url: `/courses/${input.relatedId}?tab=plan`,
        },
      },
      deps,
    )
  }

  const lessonLabel = cleanLabel(input.targetLabel, 'your lesson')
  const title = "Kavi's draft is ready"
  const body = `Kavi drafted the summary of ${lessonLabel}. Check it before you complete it.`
  return deliverNotification(
    {
      schoolId: input.schoolId,
      event: 'kavi_draft_ready',
      recipients: { recipientIds: [input.recipientPersonId] },
      title,
      body,
      relatedEntityType: 'lesson',
      relatedEntityId: input.relatedId,
      push: {
        body,
        url: `/lessons/${input.relatedId}/summary`,
      },
    },
    deps,
  )
}
