import { Text } from '@react-email/components'
import type { HomeworkSetEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, courseRow, formatEmailDateTime, templateStyles, type EmailChrome } from './shared'

/** NTF-401 (archived email spec 4, New assignment). Essential: it carries the due date and cannot be switched off. */
export function HomeworkSetEmail({ logoUrl, footer, timeZone, ...input }: HomeworkSetEmailInput & EmailChrome) {
  return <BrandedLayout preview={`New homework: ${input.homeworkTitle}`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>Your next homework is ready.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.firstName}! {input.tutorName} just set some new homework.</Text>
    <EmailCard title={input.homeworkTitle} rows={[{ label: 'Due', value: formatEmailDateTime(input.deadlineAt, timeZone) }, ...courseRow(input.courseName, input.homeworkTitle)]} />
    <EmailButton href={input.homeworkUrl}>Open the homework</EmailButton>
    <KaviSignOff line="Don&apos;t leave it till the last minute. 👀" heart={false} />
  </BrandedLayout>
}
