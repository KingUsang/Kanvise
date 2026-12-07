import { Link, Text } from '@react-email/components'
import type { PaymentBookingEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailHeading, templateStyles, type EmailChrome } from './shared'

export function PaymentBookingEmail({ logoUrl, footer, ...input }: PaymentBookingEmailInput & EmailChrome) {
  const payer = input.audience === 'payer'
  if (input.kind === 'cancelled') {
    return <BrandedLayout preview={`${input.title} was cancelled.`} logoUrl={logoUrl} footer={footer}>
      <EmailHeading eyebrow="LESSON CANCELLED">{payer ? 'Your lesson was cancelled.' : `${input.otherName} cancelled their lesson.`}</EmailHeading>
      <Text style={templateStyles.copy}>{payer ? <>Your booking for <strong>{input.title}</strong> with {input.tutorName} was cancelled. {input.free ? 'Pick a new time whenever you are ready.' : 'Your payment still counts: pick a new time whenever you are ready.'}</> : <><strong>{input.title}</strong> was cancelled by {input.otherName}. They can pick a new time. The time is free again.</>}</Text>
      {input.whenText ? <Text style={templateStyles.detail}><strong>Was:</strong> {input.whenText}</Text> : null}
      <EmailButton href={input.actionUrl}>{input.actionLabel}</EmailButton>
    </BrandedLayout>
  }
  if (input.kind === 'pick_reminder') {
    return <BrandedLayout preview={`Pick a time for ${input.title}.`} logoUrl={logoUrl} footer={footer}>
      <EmailHeading eyebrow="ONE STEP LEFT">Hi {input.firstName}, pick your lesson time.</EmailHeading>
      <Text style={templateStyles.copy}>You paid for <strong>{input.title}</strong> with {input.tutorName}, but you have not chosen a time yet.</Text>
      <EmailButton href={input.actionUrl}>{input.actionLabel}</EmailButton>
    </BrandedLayout>
  }
  return <BrandedLayout preview={`${input.title} is booked.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading eyebrow="LESSON BOOKED">{payer ? `You're booked, ${input.firstName}.` : `${input.otherName} booked a lesson.`}</EmailHeading>
    <Text style={templateStyles.copy}>{payer ? <><strong>{input.title}</strong> with {input.tutorName} is on the calendar.</> : <><strong>{input.title}</strong> is on your calendar.</>}</Text>
    {input.whenText ? <Text style={templateStyles.detail}><strong>When:</strong> {input.whenText}</Text> : null}
    <EmailButton href={input.actionUrl}>{input.actionLabel}</EmailButton>
    <Text style={templateStyles.note}>A calendar invite is attached. {payer && !input.free ? 'You can cancel or change the time from the link in your receipt, until the notice window closes.' : ''}</Text>
    {payer && input.manageUrl ? <Text style={templateStyles.note}><Link href={input.manageUrl}>Change or cancel this lesson</Link></Text> : null}
  </BrandedLayout>
}
