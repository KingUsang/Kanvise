import { Text } from '@react-email/components'
import type { ClassCancellationEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, formatEmailDateTime, templateStyles, type EmailChrome } from './shared'

/** Class cancelled (archived email spec 17): no playful touch. */
export function ClassCancellationEmail({ logoUrl, footer, timeZone, ...input }: ClassCancellationEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.classTitle} has been cancelled.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>Just a heads up.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.firstName}, <strong>{input.classTitle}</strong> has been cancelled by {input.schoolName}. We&apos;ll let you know if a new lesson is scheduled.</Text>
    <EmailCard tone="quiet" title={input.classTitle} rows={[
      { label: 'Was due', value: formatEmailDateTime(input.scheduledAt, timeZone) },
      ...(input.reason ? [{ label: 'Reason', value: input.reason }] : []),
    ]} />
    {input.dashboardUrl ? <EmailButton href={input.dashboardUrl}>{input.actionLabel || 'See your lessons'}</EmailButton> : null}
    <KaviSignOff heart={false} />
  </BrandedLayout>
}
