import { Text } from '@react-email/components'
import type { StartingCheckFinishedEmailInput, StartingCheckReminderEmailInput, StartingCheckSentEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailHeading, KaviSignOff, templateStyles, type EmailChrome } from './shared'

export function StartingCheckSentEmail({ logoUrl, footer, ...input }: StartingCheckSentEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.tutorName} sent you a short check.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>Your short check is ready.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.firstName}! {input.tutorName} sent you a short check before your first lesson in <strong>{input.courseName}</strong>.</Text>
    <EmailButton href={input.checkUrl}>Start the check</EmailButton>
    <KaviSignOff />
  </BrandedLayout>
}

export function StartingCheckReminderEmail({ logoUrl, footer, ...input }: StartingCheckReminderEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.tutorName}'s short check is waiting.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>Your short check is waiting.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.firstName}! {input.tutorName}&apos;s short check is still waiting for you.</Text>
    <EmailButton href={input.checkUrl}>Carry on with the check</EmailButton>
    <KaviSignOff />
  </BrandedLayout>
}

export function StartingCheckFinishedEmail({ logoUrl, footer, ...input }: StartingCheckFinishedEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.studentName} finished the starting check.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>A starting check is finished.</EmailHeading>
    <Text style={templateStyles.copy}>{input.studentName} finished the starting check for <strong>{input.courseName}</strong>.</Text>
    <EmailButton href={input.resultsUrl}>See the results</EmailButton>
    <KaviSignOff />
  </BrandedLayout>
}
