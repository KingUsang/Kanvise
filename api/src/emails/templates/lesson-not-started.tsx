import { Text } from '@react-email/components'
import type { LessonNotStartedEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, courseRow, formatEmailDateTime, templateStyles, type EmailChrome } from './shared'

/** NTF-212: 10 minutes after the start time, the lesson has not started. */
export function LessonNotStartedEmail({ logoUrl, footer, timeZone, ...input }: LessonNotStartedEmailInput & EmailChrome) {
  return <BrandedLayout preview={`Your ${input.time} lesson hasn't started.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>Your lesson hasn&apos;t started yet.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.firstName}, <strong>{input.classTitle}</strong> was due to start at {input.time}, and the room isn&apos;t open yet. Your students can only come in once you start it.</Text>
    <EmailCard title={input.classTitle} rows={[{ label: 'Was due to start', value: formatEmailDateTime(input.startsAt, timeZone) }, ...courseRow(input.courseName, input.classTitle)]} />
    <EmailButton href={input.classroomUrl}>Open the classroom</EmailButton>
    <KaviSignOff heart={false} />
  </BrandedLayout>
}
