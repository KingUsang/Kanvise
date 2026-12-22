import { Text } from '@react-email/components'
import type { PaymentReceivedEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, formatEmailDateTime, templateStyles, type EmailChrome } from './shared'

/** Payment received (archived email spec 14), to the tutor and admins. */
export function PaymentReceivedEmail({ logoUrl, footer, timeZone, ...input }: PaymentReceivedEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.payerName} paid ${input.price} for ${input.title}.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>You&apos;ve got a payment.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.firstName}! Good news: {input.payerName} paid for <strong>{input.title}</strong>.</Text>
    <EmailCard title={input.title} rows={[
      { label: 'Amount', value: input.price },
      { label: 'From', value: input.payerName },
      { label: 'Paid on', value: formatEmailDateTime(input.paidAt, timeZone) },
      { label: 'Reference', value: input.reference },
    ]} />
    <EmailButton href={input.paymentsUrl}>See the payment</EmailButton>
    <KaviSignOff line="One less thing to keep track of." />
  </BrandedLayout>
}
