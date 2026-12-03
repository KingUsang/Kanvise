import { Text } from '@react-email/components'
import type { LessonLifecycleEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailHeading, formatEmailDateTime, templateStyles, type EmailChrome } from './shared'

export function LessonLifecycleEmail({ logoUrl, footer, timeZone, ...input }: LessonLifecycleEmailInput & EmailChrome) {
  return <BrandedLayout preview={input.subject} logoUrl={logoUrl} footer={footer}>
    <EmailHeading eyebrow="LESSON UPDATE">{input.subject}</EmailHeading>
    <Text style={templateStyles.copy}>Hi {input.firstName}, <strong>{input.message}</strong></Text>
    <Text style={templateStyles.detail}><strong>Lesson:</strong> {input.classTitle}<br /><strong>Starts:</strong> {formatEmailDateTime(input.startsAt, timeZone)}<br /><strong>Course:</strong> {input.courseName}</Text>
    <EmailButton href={input.actionUrl}>{input.actionLabel || 'Open lesson'}</EmailButton>
  </BrandedLayout>
}
