import { Text } from '@react-email/components'
import type { MockPublishedEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, courseRow, formatEmailDateTime, templateStyles, type EmailChrome } from './shared'

/** New mock available (archived email spec 7). */
export function MockPublishedEmail({ logoUrl, footer, timeZone, ...input }: MockPublishedEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.mockTitle} is ready.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>Your mock is ready.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.firstName}! <strong>{input.mockTitle}</strong> is ready for you. No more excuses. 😂</Text>
    <EmailCard title={input.mockTitle} rows={[
      ...(input.closesAt ? [{ label: 'Open until', value: formatEmailDateTime(input.closesAt, timeZone) }] : []),
      ...courseRow(input.courseName, input.mockTitle),
    ]} />
    <EmailButton href={input.mockUrl}>Take the mock</EmailButton>
    <KaviSignOff line="Good luck. I&apos;ll be watching. 👀" heart={false} />
  </BrandedLayout>
}
