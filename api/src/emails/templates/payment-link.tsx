import { Text } from '@react-email/components'
import type { PaymentLinkEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, formatEmailDateTime, templateStyles, type EmailChrome } from './shared'

export function PaymentLinkEmail({ logoUrl, footer, timeZone, ...input }: PaymentLinkEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.tutorName} sent you a payment link for ${input.title}.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>Your lesson is one step away.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.clientName}! {input.tutorName} sent you a link to pay for <strong>{input.title}</strong>.</Text>
    <EmailCard title={input.title} rows={[
      { label: 'Price', value: input.price },
      { label: 'When', value: input.startsAt ? formatEmailDateTime(input.startsAt, timeZone) : 'You pick a time after you pay' },
    ]} />
    <EmailButton href={input.payUrl}>Pay {input.price}</EmailButton>
    <Text style={templateStyles.note}>You don&apos;t need a Kanvise account.</Text>
    <KaviSignOff />
  </BrandedLayout>
}
