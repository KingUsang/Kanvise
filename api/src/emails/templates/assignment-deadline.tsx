import { Text } from '@react-email/components'
import type { AssignmentDeadlineEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, courseRow, formatEmailDateTime, templateStyles, type EmailChrome } from './shared'

export function AssignmentDeadlineEmail({ logoUrl, footer, timeZone, ...input }: AssignmentDeadlineEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.assignmentTitle} is due soon.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>The clock is ticking.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.firstName}! <strong>{input.assignmentTitle}</strong> is due soon.</Text>
    <EmailCard title={input.assignmentTitle} rows={[{ label: 'Due', value: formatEmailDateTime(input.deadlineAt, timeZone) }, ...courseRow(input.courseName, input.assignmentTitle)]} />
    <EmailButton href={input.assignmentUrl}>Open the assignment</EmailButton>
    <KaviSignOff line="Don&apos;t leave it till the last minute. 👀" heart={false} />
  </BrandedLayout>
}
