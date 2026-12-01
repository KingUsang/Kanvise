import { Text } from '@react-email/components'
import type { SummaryToWriteEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailHeading, formatEmailDateTime, templateStyles, type EmailChrome } from './shared'

export function SummaryToWriteEmail({ logoUrl, footer, timeZone, ...input }: SummaryToWriteEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.lessonTitle} summary is still waiting.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading eyebrow="SUMMARY REMINDER">Summary still to write</EmailHeading>
    <Text style={templateStyles.copy}>Hi {input.firstName}, <strong>{input.lessonTitle}</strong> for {input.courseName} is still waiting for its summary.</Text>
    <Text style={templateStyles.detail}><strong>Lesson ended:</strong> {formatEmailDateTime(input.endedAt, timeZone)}</Text>
    <EmailButton href={input.summaryUrl}>Write summary</EmailButton>
  </BrandedLayout>
}
