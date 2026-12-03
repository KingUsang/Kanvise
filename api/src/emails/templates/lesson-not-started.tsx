import { Text } from '@react-email/components'
import type { LessonNotStartedEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailHeading, formatEmailDateTime, templateStyles, type EmailChrome } from './shared'

export function LessonNotStartedEmail({ logoUrl, footer, timeZone, ...input }: LessonNotStartedEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.time} lesson hasn't started.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading eyebrow="LESSON ALERT">Your lesson hasn't started on time.</EmailHeading>
    <Text style={templateStyles.copy}>Hi {input.firstName}, <strong>{input.classTitle}</strong> for {input.courseName} hasn't started yet.</Text>
    <Text style={templateStyles.detail}><strong>Scheduled:</strong> {formatEmailDateTime(input.startsAt, timeZone)}</Text>
    <EmailButton href={input.classroomUrl}>Open classroom</EmailButton>
    <Text style={templateStyles.note}>Open the classroom when you are ready to start.</Text>
  </BrandedLayout>
}
