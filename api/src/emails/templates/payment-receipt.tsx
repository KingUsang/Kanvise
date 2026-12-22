import { Text } from '@react-email/components'
import type { PaymentReceiptEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, formatEmailDateTime, templateStyles, type CardRow, type EmailChrome } from './shared'

/** The payer's receipt (archived email spec 14, Payment received), with the one next step. */
export function PaymentReceiptEmail({ logoUrl, footer, timeZone, ...input }: PaymentReceiptEmailInput & EmailChrome) {
  const rows: CardRow[] = [
    { label: 'Paid', value: input.price },
    { label: 'To', value: input.tutorName },
    ...(input.startsAt ? [{ label: 'Lesson', value: formatEmailDateTime(input.startsAt, timeZone) }] : []),
    { label: 'Paid on', value: formatEmailDateTime(input.paidAt, timeZone) },
    { label: 'Reference', value: input.paymentReference },
  ]
  return <BrandedLayout preview={`Payment received for ${input.title}.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>Payment received.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.payerName}! Your payment for <strong>{input.title}</strong> went through.</Text>
    <EmailCard title={input.title} rows={rows} />
    {input.actionUrl ? <EmailButton href={input.actionUrl}>{input.actionLabel || 'Open Kanvise'}</EmailButton> : null}
    <Text style={templateStyles.note}>Keep this email as your receipt.</Text>
    <KaviSignOff line="One less thing to keep track of." />
  </BrandedLayout>
}
