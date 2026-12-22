import { Link, Text } from '@react-email/components'
import type { PaymentBookingEmailInput } from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, formatEmailDateTime, templateStyles, type CardRow, type EmailChrome } from './shared'

/** Booked, cancelled by the booker, and "you haven't picked a time yet", to the booker or the tutor. */
export function PaymentBookingEmail({ logoUrl, footer, timeZone, ...input }: PaymentBookingEmailInput & EmailChrome) {
  const payer = input.audience === 'payer'
  const when = input.startsAt ? formatEmailDateTime(input.startsAt, timeZone) : null
  if (input.kind === 'cancelled') {
    return <BrandedLayout preview={`${input.title} was cancelled.`} logoUrl={logoUrl} footer={footer}>
      <EmailHeading>Just a heads up.</EmailHeading>
      <Text style={templateStyles.copy}>{payer
        ? <>Hey {input.firstName}, your lesson <strong>{input.title}</strong> with {input.tutorName} was cancelled. You can pick a new time whenever you&apos;re ready.</>
        : <>Hey {input.firstName}, {input.otherName} cancelled <strong>{input.title}</strong>. That time is free again.</>}</Text>
      <EmailCard tone="quiet" title={input.title} rows={when ? [{ label: 'Was', value: when }] : []} />
      <EmailButton href={input.actionUrl}>{input.actionLabel}</EmailButton>
      <KaviSignOff heart={false} />
    </BrandedLayout>
  }
  if (input.kind === 'pick_reminder') {
    return <BrandedLayout preview={`Pick a time for ${input.title}.`} logoUrl={logoUrl} footer={footer}>
      <EmailHeading>One step left.</EmailHeading>
      <Text style={templateStyles.copy}>Hey {input.firstName}! You&apos;ve paid for <strong>{input.title}</strong> with {input.tutorName}, but you haven&apos;t picked a time yet.</Text>
      <EmailButton href={input.actionUrl}>{input.actionLabel}</EmailButton>
      <KaviSignOff line="It only takes a minute. 👀" />
    </BrandedLayout>
  }
  const rows: CardRow[] = []
  if (when) rows.push({ label: 'When', value: when })
  rows.push({ label: payer ? 'Tutor' : 'Student', value: payer ? input.tutorName : input.otherName })
  if (payer && !input.free && input.paidText) rows.push({ label: 'Paid', value: input.paidText })
  return <BrandedLayout preview={`${input.title} is booked.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>{payer ? 'You\u2019re booked.' : 'A new lesson is booked.'}</EmailHeading>
    <Text style={templateStyles.copy}>{payer
      ? <>Hey {input.firstName}! <strong>{input.title}</strong> with {input.tutorName} is on the calendar. Your button below opens the lesson: no account needed.</>
      : <>Hey {input.firstName}! {input.otherName} booked <strong>{input.title}</strong>{input.free ? ' through your booking link' : ' and paid'}.</>}</Text>
    <EmailCard title={input.title} rows={rows} />
    <EmailButton href={input.actionUrl}>{input.actionLabel}</EmailButton>
    <Text style={templateStyles.note}>A calendar invite is attached.{payer && !input.free && input.paidText ? ' Keep this email as your receipt.' : ''}</Text>
    {payer && input.manageUrl ? <Text style={templateStyles.note}><Link href={input.manageUrl}>Change or cancel this lesson</Link></Text> : null}
    <KaviSignOff line="See you there!" />
  </BrandedLayout>
}
