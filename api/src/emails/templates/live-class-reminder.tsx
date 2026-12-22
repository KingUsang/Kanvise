import { Text } from '@react-email/components'
import type { LiveClassReminderEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, courseRow, formatEmailDateTime, templateStyles, type EmailChrome } from './shared'

/** Class reminder (archived email spec 12). */
export function LiveClassReminderEmail({ logoUrl, footer, timeZone, ...input }: LiveClassReminderEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.classTitle} starts soon.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>See you in class.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.firstName}! Just a little heads up: <strong>{input.classTitle}</strong> starts soon.</Text>
    <EmailCard title={input.classTitle} rows={[{ label: 'Starts', value: formatEmailDateTime(input.startsAt, timeZone) }, ...courseRow(input.courseName, input.classTitle)]} />
    <EmailButton href={input.joinUrl}>Join lesson</EmailButton>
    <KaviSignOff line="See you in there!" />
  </BrandedLayout>
}
