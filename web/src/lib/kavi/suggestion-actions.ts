import { setTopicStatus } from '@/lib/course-plan-api'
import { coursePlanQueryKeys } from '@/lib/course-plan-query-keys'
import { dashboardQueryKeys } from '@/lib/dashboard-session'
import { submitKaviFeedback, updateKaviDraftStatus } from '@/lib/kavi/api'
import type { KaviSuggestionCardDraft } from '@/lib/kavi/types'
import { lessonQueryKeys, setLessonTopic } from '@/lib/lessons-api'
import { toast } from '@/lib/toast'
import type { QueryClient } from '@tanstack/react-query'
import type { KaviDismissReason } from '@/components/kavi/kavi-suggestion-card'

export type KaviHomeworkPrefill = {
  courseId: string
  title: string
  instructions: string
  draftId: string | null
}

export async function applyKaviSuggestionCard(params: {
  card: KaviSuggestionCardDraft
  draftId: string | null
  accountId: string | null
  queryClient: QueryClient
  onOpenHomework: (prefill: KaviHomeworkPrefill) => void
}): Promise<boolean> {
  const { card, draftId, accountId, queryClient, onOpenHomework } = params
  const { action } = card

  if (action.kind === 'schedule_lesson') {
    return false
  }

  if (action.kind === 'set_homework') {
    onOpenHomework({
      courseId: action.course_id,
      title: action.title,
      instructions: action.instructions,
      draftId,
    })
    return false
  }

  if (action.kind === 'set_lesson_topic') {
    try {
      await setLessonTopic(action.lesson_id, { plan_topic_id: action.topic_id })
    } catch {
      toast.info("We couldn't set the topic. Try again.")
      throw new Error('topic_failed')
    }
    void queryClient.invalidateQueries({ queryKey: lessonQueryKeys.all(accountId) })
    void queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.summary })
    toast.undo({
      text: `Topic set to ${action.topic_title}.`,
      onUndo: () => {
        void setLessonTopic(action.lesson_id, { plan_topic_id: null })
          .catch(() =>
            toast.info("We couldn't undo that. Open the lesson to change the topic."),
          )
          .finally(() => {
            void queryClient.invalidateQueries({ queryKey: lessonQueryKeys.all(accountId) })
            void queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.summary })
          })
      },
    })
  } else if (action.kind === 'make_topic_next') {
    try {
      await setTopicStatus(action.course_id, action.topic_id, {
        student_id: action.student_id ?? 'everyone',
        status: 'next',
        why: card.evidence_label,
      })
    } catch {
      toast.info("We couldn't add that topic to Next. Try again.")
      throw new Error('next_failed')
    }
    void queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.summary })
    void queryClient.invalidateQueries({ queryKey: coursePlanQueryKeys(accountId).course(action.course_id) })
    toast.success('Added to Next.')
  }

  if (draftId) {
    void updateKaviDraftStatus(draftId, 'used').catch(() => undefined)
  }
  return true
}

export function dismissKaviSuggestion(params: {
  ruleCardKey?: string
  draftId?: string
  reasonChip?: KaviDismissReason | null
}) {
  if (!params.draftId && !params.ruleCardKey) return
  void submitKaviFeedback({
    ...(params.draftId ? { draft_id: params.draftId } : { rule_card_key: params.ruleCardKey }),
    feature: 'suggestion_cards',
    rating: 'not_now',
    ...(params.reasonChip ? { reason_chip: params.reasonChip } : {}),
  }).catch(() => undefined)
}
