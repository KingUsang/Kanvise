import { Text } from '@react-email/components'
import type { SummaryToWriteEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, courseRow, formatEmailDateTime, templateStyles, type EmailChrome } from './shared'

export function SummaryToWriteEmail({ logoUrl, footer, timeZone, ...input }: SummaryToWriteEmailInput & EmailChrome) {
  return <BrandedLayout preview={`The summary of ${input.lessonTitle} is still waiting.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>One summary still to write.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.firstName}, your students are waiting to hear how <strong>{input.lessonTitle}</strong> went. A few lines is enough, and I can draft it with you.</Text>
    <EmailCard title={input.lessonTitle} rows={[{ label: 'Lesson ended', value: formatEmailDateTime(input.endedAt, timeZone) }, ...courseRow(input.courseName, input.lessonTitle)]} />
    <EmailButton href={input.summaryUrl}>Write the summary</EmailButton>
    <KaviSignOff />
  </BrandedLayout>
}
