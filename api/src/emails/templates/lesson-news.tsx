import { Text } from '@react-email/components'
import type { LessonNewsEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, formatEmailDateTime, templateStyles, type CardRow, type EmailChrome } from './shared'

/** Subjects for lesson news (archived email spec voice: specific, true). */
export function lessonNewsSubject(input: LessonNewsEmailInput): string {
  if (input.kind === 'lesson_started') return `${input.tutorName} has started your lesson 👀`
  if (input.kind === 'summary_ready') return `How ${input.lessonTitle} went 👀`
  if (input.kind === 'recording_ready') return `Your recording of ${input.lessonTitle} is ready 👀`
  return `You missed ${input.lessonTitle}`
}

export function LessonNewsEmail({ logoUrl, footer, timeZone, ...input }: LessonNewsEmailInput & EmailChrome) {
  const when = formatEmailDateTime(input.startsAt, timeZone)
  const rows: CardRow[] = [{ label: 'Lesson', value: when }, { label: 'Tutor', value: input.tutorName }]
  if (input.kind === 'summary_ready') {
    if (input.wentWell?.trim()) rows.push({ label: 'What went well', value: input.wentWell.trim() })
    if (input.workOn?.trim()) rows.push({ label: 'What to work on', value: input.workOn.trim() })
  }
  const copy = {
    lesson_started: { heading: 'Your lesson has started.', hook: <>Hey {input.firstName}! {input.tutorName} just started <strong>{input.lessonTitle}</strong>. Come on in.</>, line: 'See you in there!' },
    summary_ready: { heading: 'Here\u2019s how your lesson went.', hook: <>Hey {input.firstName}! {input.tutorName} wrote up <strong>{input.lessonTitle}</strong>, so you know what to work on next.</>, line: 'Go take a look. 👀' },
    recording_ready: { heading: 'Your recording is ready.', hook: <>Hey {input.firstName}! The recording of <strong>{input.lessonTitle}</strong> is ready to watch, if you want to go over anything again.</>, line: null },
    missed: { heading: 'We missed you today.', hook: <>Hey {input.firstName}, you weren&apos;t in <strong>{input.lessonTitle}</strong>. {input.tutorName} will be in touch about the next one.</>, line: null },
  }[input.kind]
  return <BrandedLayout preview={lessonNewsSubject(input)} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>{copy.heading}</EmailHeading>
    <Text style={templateStyles.copy}>{copy.hook}</Text>
    <EmailCard tone={input.kind === 'missed' ? 'quiet' : 'brand'} title={input.lessonTitle} rows={rows} />
    {input.actionUrl ? <EmailButton href={input.actionUrl}>{input.actionLabel || 'Open the lesson'}</EmailButton> : null}
    <KaviSignOff line={copy.line ?? undefined} heart={input.kind !== 'missed'} />
  </BrandedLayout>
}
