import { Text } from '@react-email/components'
import type { MockFullyGradedEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, templateStyles, type EmailChrome } from './shared'

/** Mock results ready (archived email spec 8). */
export function MockFullyGradedEmail({ logoUrl, footer, ...input }: MockFullyGradedEmailInput & EmailChrome) {
  return <BrandedLayout preview={`Your ${input.mockTitle} result is ready.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>Okay… let&apos;s see how you did.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.firstName}! Every part of <strong>{input.mockTitle}</strong> has been marked. Your score isn&apos;t the only thing worth looking at: the results show where you lost marks, so you know what to work on next.</Text>
    <EmailCard title={input.mockTitle} rows={[{ label: 'You scored', value: input.score }]} />
    <EmailButton href={input.resultsUrl}>See your results</EmailButton>
    <KaviSignOff line="Go take a look. 👀" />
  </BrandedLayout>
}
