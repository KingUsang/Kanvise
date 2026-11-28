import { BellRing, CalendarDays, ClipboardCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, Panel } from '@/components/ui/card'
import { EntityIcon } from '@/components/ui/entity-icon'
import { firstDayCard, formatHomeDate, NO_LESSON_TITLE, NOTHING_DUE, noLessonLine, REMINDER_CARD_TITLE, studentGreeting } from '@/lib/student-home'

/**
 * Home for a student with nothing scheduled (09 SA-03 and Empty first day).
 * Lesson, homework and summary rows arrive with steps 4 and 5; until then the
 * cards below are all a student can have.
 */
export function StudentHomeView({ firstName, tutor, today, timeZone, reminder }: {
  firstName: string
  /** The tutor's or agency's name, as the student knows them. */
  tutor: string
  today: Date
  timeZone?: string | null
  /** The one-time reminder card; left out once the student has answered it. */
  reminder?: { onTurnOn: () => void; onNotNow: () => void; pending?: boolean; error?: string | null } | null
}) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-dashboard-gutter py-6 sm:py-8">
      <header>
        <h1 className="text-dashboard-page-title font-bold text-dashboard-foreground md:text-dashboard-page-title-desktop">{studentGreeting(firstName)}</h1>
        <p className="mt-1 text-dashboard-small text-dashboard-muted">{formatHomeDate(today, timeZone)}</p>
      </header>

      {reminder ? (
        <Card aria-label={REMINDER_CARD_TITLE} className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-dashboard-highlight text-dashboard-primary"><BellRing className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-dashboard-foreground">{REMINDER_CARD_TITLE}</p>
            {reminder.error ? <p role="alert" className="mt-1 text-dashboard-small text-dashboard-danger">{reminder.error}</p> : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={reminder.onTurnOn} pending={reminder.pending}>Turn on notifications</Button>
            <Button variant="quiet" onClick={reminder.onNotNow} disabled={reminder.pending}>Not now</Button>
          </div>
        </Card>
      ) : null}

      <Panel title="Next lesson" aria-label="Next lesson">
        <div className="flex items-start gap-3">
          <EntityIcon entity="lesson" size="lg" />
          <div className="min-w-0">
            <p className="font-semibold text-dashboard-foreground">{NO_LESSON_TITLE}</p>
            <p className="mt-0.5 text-dashboard-small text-dashboard-muted">{noLessonLine(tutor)}</p>
          </div>
        </div>
      </Panel>

      <Panel title="To do" aria-label="To do">
        <div className="flex items-center gap-3 text-dashboard-muted">
          <ClipboardCheck aria-hidden="true" className="size-5 shrink-0" />
          <p className="text-sm">{NOTHING_DUE}</p>
        </div>
      </Panel>

      <Card className="flex items-start gap-3 bg-dashboard-surface-subtle">
        <CalendarDays aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-dashboard-primary" />
        <p className="text-sm leading-6 text-dashboard-foreground">{firstDayCard(tutor)}</p>
      </Card>
    </div>
  )
}
