import { Text } from '@react-email/components'
import type { PaymentLinkEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailHeading, templateStyles, type EmailChrome } from './shared'

export function PaymentLinkEmail({ logoUrl, footer, ...input }: PaymentLinkEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.tutorName} sent you a payment link for ${input.title}.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading eyebrow="PAYMENT LINK">Hi {input.clientName}, here is your payment link.</EmailHeading>
    <Text style={templateStyles.copy}><strong>{input.tutorName}</strong> would like you to pay for <strong>{input.title}</strong>.</Text>
    <Text style={templateStyles.detail}><strong>Price:</strong> {input.price}</Text>
    <Text style={templateStyles.detail}><strong>When:</strong> {input.whenText || 'You pick a time after you pay.'}</Text>
    <EmailButton href={input.payUrl}>Pay {input.price}</EmailButton>
    <Text style={templateStyles.note}>Pay by card from anywhere. You don&apos;t need a Kanvise account. If the price is in another currency, your bank converts it when the payment is made.</Text>
  </BrandedLayout>
}
