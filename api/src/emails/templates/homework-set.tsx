import { Text } from '@react-email/components'
import type { HomeworkSetEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailHeading, formatEmailDateTime, templateStyles, type EmailChrome } from './shared'

/** NTF-401 is an essential email: it carries the due date and cannot be switched off. */
export function HomeworkSetEmail({ logoUrl, footer, timeZone, ...input }: HomeworkSetEmailInput & EmailChrome) {
  return <BrandedLayout preview={`New homework: ${input.homeworkTitle}`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading eyebrow="NEW HOMEWORK">Your tutor set some homework.</EmailHeading>
    <Text style={templateStyles.copy}>Hi {input.firstName}, {input.tutorName} set <strong>{input.homeworkTitle}</strong> for {input.courseName}.</Text>
    <Text style={templateStyles.detail}><strong>Due:</strong> {formatEmailDateTime(input.deadlineAt, timeZone)}</Text>
    <EmailButton href={input.homeworkUrl}>Open homework</EmailButton>
  </BrandedLayout>
}
