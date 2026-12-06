import { Text } from '@react-email/components'
import type { PaymentReceiptEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailHeading, formatLongEmailDate, templateStyles, type EmailChrome } from './shared'

export function PaymentReceiptEmail({ logoUrl, footer, timeZone, ...input }: PaymentReceiptEmailInput & EmailChrome) {
  return <BrandedLayout preview={`Payment received for ${input.title}.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading eyebrow="PAYMENT RECEIVED">Thank you, {input.payerName}.</EmailHeading>
    <Text style={templateStyles.copy}>Your payment to <strong>{input.tutorName}</strong> for <strong>{input.title}</strong> was successful.</Text>
    <Text style={templateStyles.detail}><strong>Amount:</strong> {input.price}</Text>
    {input.nairaCharged ? <Text style={templateStyles.detail}><strong>Charged to your card as:</strong> {input.nairaCharged}. Your bank converts it.</Text> : null}
    <Text style={templateStyles.detail}><strong>Reference:</strong> {input.paymentReference}</Text>
    <Text style={templateStyles.detail}><strong>Paid:</strong> {formatLongEmailDate(input.paidAt, timeZone)}</Text>
    {input.whenText ? <Text style={templateStyles.detail}><strong>When:</strong> {input.whenText}</Text> : null}
    <EmailButton href={input.actionUrl}>{input.actionLabel}</EmailButton>
    <Text style={templateStyles.note}>Keep this email as your receipt. This link is personal to you, so please don&apos;t share it.</Text>
  </BrandedLayout>
}
