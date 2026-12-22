import { Text } from '@react-email/components'
import type { SubmissionGradedEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, templateStyles, type EmailChrome } from './shared'

export function SubmissionGradedEmail({ logoUrl, footer, ...input }: SubmissionGradedEmailInput & EmailChrome) {
  return <BrandedLayout preview={`Your ${input.assignmentTitle} has been marked.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>Okay… let&apos;s see how you did.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.firstName}! Your work on <strong>{input.assignmentTitle}</strong> has been marked.</Text>
    <EmailCard title={input.assignmentTitle} rows={[
      { label: 'Score', value: input.score },
      ...(input.feedback ? [{ label: 'Feedback', value: input.feedback }] : []),
    ]} />
    <EmailButton href={input.submissionUrl}>See the feedback</EmailButton>
    <KaviSignOff line="Go take a look. 👀" />
  </BrandedLayout>
}
