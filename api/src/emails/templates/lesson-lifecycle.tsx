import { Text } from '@react-email/components'
import type { LessonLifecycleEmailInput, LessonLifecycleKind } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, courseRow, formatEmailDateTime, templateStyles, type CardRow, type EmailChrome } from './shared'

/** The subject of a lesson change (archived email spec 16 and 16 bis): short, true, no time in it. */
export function lessonLifecycleSubject(input: LessonLifecycleEmailInput): string {
  const kind: LessonLifecycleKind = input.kind ?? 'message'
  if (kind === 'scheduled') return 'It\u2019s on the calendar 👀'
  if (kind === 'series_scheduled') return `Your ${input.seriesCount ?? ''} lessons are on the calendar 👀`.replace('  ', ' ')
  if (kind === 'rescheduled') return 'Tiny change: your lesson has moved'
  if (kind === 'series_changed') return 'Tiny change: your lessons have moved'
  if (kind === 'added') return `You\u2019ve been added to ${input.classTitle}`
  if (kind === 'removed') return `You\u2019re no longer on ${input.classTitle}`
  return input.subject || input.classTitle
}

export function LessonLifecycleEmail({ logoUrl, footer, timeZone, ...input }: LessonLifecycleEmailInput & EmailChrome) {
  const kind: LessonLifecycleKind = input.kind ?? 'message'
  const when = formatEmailDateTime(input.startsAt, timeZone)
  const was = input.previousStartsAt ? formatEmailDateTime(input.previousStartsAt, timeZone) : null
  const rows: CardRow[] = kind === 'rescheduled' || kind === 'series_changed'
    ? [{ label: kind === 'series_changed' ? 'From' : 'Now', value: when, ...(was ? { was } : {}) }]
    : [{ label: kind === 'series_scheduled' ? 'First lesson' : 'When', value: when }]
  if (input.tutorName) rows.push({ label: 'Tutor', value: input.tutorName })
  rows.push(...courseRow(input.courseName, input.classTitle))
  const copy = {
    scheduled: { heading: 'Your lesson is scheduled.', hook: <>Hey {input.firstName}! <strong>{input.classTitle}</strong> is on the calendar.</>, line: 'See you there!' },
    series_scheduled: { heading: 'Your lessons are scheduled.', hook: <>Hey {input.firstName}! {input.seriesCount ?? 'Your'} lessons of <strong>{input.classTitle}</strong> are on the calendar.</>, line: 'See you there!' },
    rescheduled: { heading: 'Your lesson has a new time.', hook: <>Hey {input.firstName}! <strong>{input.classTitle}</strong> has moved.</>, line: 'Just wanted to make sure you didn\u2019t miss it. 👀' },
    series_changed: { heading: 'Your lessons have a new time.', hook: <>Hey {input.firstName}! Your lessons of <strong>{input.classTitle}</strong> have moved.</>, line: 'Just wanted to make sure you didn\u2019t miss it. 👀' },
    added: { heading: 'You\u2019re in.', hook: <>Hey {input.firstName}! You&apos;ve been added to <strong>{input.classTitle}</strong>.</>, line: 'See you there!' },
    removed: { heading: 'Just a heads up.', hook: <>Hey {input.firstName}, you&apos;re no longer on <strong>{input.classTitle}</strong>. If that&apos;s a surprise, your tutor can tell you more.</>, line: null },
    message: { heading: input.subject || input.classTitle, hook: <>Hey {input.firstName}, {input.message}</>, line: null },
  }[kind]
  return <BrandedLayout preview={lessonLifecycleSubject(input)} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>{copy.heading}</EmailHeading>
    <Text style={templateStyles.copy}>{copy.hook}</Text>
    <EmailCard tone={kind === 'removed' ? 'quiet' : 'brand'} title={input.classTitle} rows={rows} />
    {input.actionUrl ? <EmailButton href={input.actionUrl}>{input.actionLabel || 'Open the lesson'}</EmailButton> : null}
    <KaviSignOff line={copy.line ?? undefined} heart={kind !== 'removed'} />
  </BrandedLayout>
}
