import { Text } from '@react-email/components'
import type { StartingCheckFinishedEmailInput, StartingCheckReminderEmailInput, StartingCheckSentEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailHeading, templateStyles, type EmailChrome } from './shared'

export function StartingCheckSentEmail({ logoUrl, footer, ...input }: StartingCheckSentEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.tutorName} sent you a short check.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading eyebrow="STARTING CHECK">Your short check is ready.</EmailHeading>
    <Text style={templateStyles.copy}>Hi {input.firstName}, {input.tutorName} sent you a short check before your first lesson in <strong>{input.courseName}</strong>.</Text>
    <EmailButton href={input.checkUrl}>Start the check</EmailButton>
  </BrandedLayout>
}

export function StartingCheckReminderEmail({ logoUrl, footer, ...input }: StartingCheckReminderEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.tutorName}'s short check is waiting.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading eyebrow="STARTING CHECK REMINDER">Your short check is waiting.</EmailHeading>
    <Text style={templateStyles.copy}>Hi {input.firstName}, {input.tutorName}'s short check is waiting for you.</Text>
    <EmailButton href={input.checkUrl}>Carry on with the check</EmailButton>
  </BrandedLayout>
}

export function StartingCheckFinishedEmail({ logoUrl, footer, ...input }: StartingCheckFinishedEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.studentName} finished the starting check.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading eyebrow="STARTING CHECK FINISHED">A starting check is finished.</EmailHeading>
    <Text style={templateStyles.copy}>{input.studentName} finished the starting check for <strong>{input.courseName}</strong>.</Text>
    <EmailButton href={input.resultsUrl}>See the results</EmailButton>
  </BrandedLayout>
}
