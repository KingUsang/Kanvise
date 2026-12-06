'use client'

import { Button, LinkButton } from '@/components/ui/button'
import { CourseSwatch, courseColorOf } from '@/components/ui/course-swatch'
import { ModalDialog } from '@/components/ui/dialog'
import { StatusChip } from '@/components/ui/status-chip'
import { lessonPersonName, type CalendarLesson } from '@/lib/lessons-api'
import { chipStatus, lessonTimeFact, statusWord } from '@/lib/lessons-format'

/** People line: names when the calendar has them, else the count. */
export function studentsText(lesson: Pick<CalendarLesson, 'students'>) {
  const { count, items } = lesson.students
  if (count === 0) return 'No students'
  if (items.length === 0) return `${count} ${count === 1 ? 'student' : 'students'}`
  const names = items.map(lessonPersonName).join(', ')
  return count > items.length ? `${names} and ${count - items.length} more` : names
}

/**
 * The lesson popover (05 CAL-05): what the lesson is, and the actions that
 * are allowed. It is a small dialog, so Close, Escape and the Back gesture
 * all close it, and it is a bottom sheet on phones.
 */
export function CalendarPopover({ lesson, zone, showTutor, canMove, canCancel, online, onClose, onReschedule, onCancel }: {
  lesson: CalendarLesson | null
  zone: string
  showTutor: boolean
  canMove: boolean
  canCancel: boolean
  online: boolean
  onClose: () => void
  onReschedule: (lesson: CalendarLesson) => void
  onCancel: (lesson: CalendarLesson) => void
}) {
  if (!lesson) return null
  const offline = "You're offline. You can change lessons when you're back online."
  return (
    <ModalDialog
      open
      onClose={onClose}
      size="sm"
      title={lesson.title}
      subtitle={lesson.course?.kind === 'lesson_only' ? 'One lesson' : (lesson.course?.name ?? 'No course')}
      footer={(
        <>
          {canMove ? <Button variant="outline" disabledReason={online ? undefined : offline} onClick={() => onReschedule(lesson)}>Reschedule</Button> : null}
          {canCancel ? <Button variant="outline" disabledReason={online ? undefined : offline} onClick={() => onCancel(lesson)}>Cancel lesson</Button> : null}
          <LinkButton variant="primary" href={`/dashboard/lessons/${lesson.id}`}>Open lesson</LinkButton>
        </>
      )}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {lesson.course ? <CourseSwatch color={courseColorOf({ id: lesson.course.id, colour: lesson.course.colour })} size="md" /> : null}
          <StatusChip status={chipStatus(lesson)} label={statusWord(lesson)} />
        </div>
        <dl className="space-y-2 text-dashboard-small">
          <div>
            <dt className="font-medium text-dashboard-foreground">Time</dt>
            <dd className="text-dashboard-muted">{lessonTimeFact(lesson, zone)}</dd>
          </div>
          {showTutor && lesson.tutor ? (
            <div>
              <dt className="font-medium text-dashboard-foreground">Tutor</dt>
              <dd className="text-dashboard-muted">{lessonPersonName(lesson.tutor)}</dd>
            </div>
          ) : null}
          <div>
            <dt className="font-medium text-dashboard-foreground">Students</dt>
            <dd className="text-dashboard-muted">{studentsText(lesson)}</dd>
          </div>
        </dl>
      </div>
    </ModalDialog>
  )
}
