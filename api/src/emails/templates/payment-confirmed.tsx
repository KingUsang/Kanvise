import { Text } from '@react-email/components'
import type { PaymentConfirmedEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, formatEmailDateTime, templateStyles, type EmailChrome } from './shared'

export function PaymentConfirmedEmail({ logoUrl, footer, timeZone, ...input }: PaymentConfirmedEmailInput & EmailChrome) {
  return <BrandedLayout preview={`Payment received for ${input.programmeName}.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>You&apos;re in.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.firstName}! Your payment to <strong>{input.schoolName}</strong> went through, and <strong>{input.programmeName}</strong> is ready for you.</Text>
    <EmailCard title={input.programmeName} rows={[
      { label: 'Paid', value: input.amount },
      { label: 'When', value: formatEmailDateTime(input.paidAt, timeZone) },
      { label: 'Reference', value: input.paymentReference },
    ]} />
    <EmailButton href={input.dashboardUrl}>Open your course</EmailButton>
    <Text style={templateStyles.note}>Keep this email as your receipt.</Text>
    <KaviSignOff />
  </BrandedLayout>
}
