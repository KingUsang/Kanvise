import { Text } from '@react-email/components'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailCard, EmailHeading, KaviSignOff, formatLongEmailDay, templateStyles, type EmailChrome } from './shared'
import type {
  AccountAccessRemovedEmailInput,
  CourseAssignedEmailInput,
  CourseTutorChangedEmailInput,
  StudentInvitationReminderEmailInput,
} from '../types'

export function StudentInvitationReminderEmail({ logoUrl, footer, timeZone, ...input }: StudentInvitationReminderEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.invitedByName} is still waiting for you on Kanvise.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>Your invitation is still waiting.</EmailHeading>
    <Text style={templateStyles.copy}>Hey! {input.invitedByName} invited you to Kanvise, where you&apos;ll see your lessons, homework and what {input.invitedByName} says after each lesson. You haven&apos;t opened it yet.</Text>
    <EmailButton href={input.inviteUrl}>Accept the invitation</EmailButton>
    <Text style={templateStyles.note}>This invitation expires on {formatLongEmailDay(input.expiresAt, timeZone)}.</Text>
    <KaviSignOff />
  </BrandedLayout>
}

export function AccountAccessRemovedEmail({ logoUrl, footer, ...input }: AccountAccessRemovedEmailInput & EmailChrome) {
  return <BrandedLayout preview={`You no longer have access to ${input.schoolName}.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>Just a heads up.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.firstName}, you no longer have access to {input.schoolName} on Kanvise. Your other Kanvise accounts are not affected.</Text>
    <KaviSignOff heart={false} />
  </BrandedLayout>
}

export function CourseAssignedEmail({ logoUrl, footer, ...input }: CourseAssignedEmailInput & EmailChrome) {
  if (input.lessonWhen) {
    return <BrandedLayout preview={`${input.courseName}, ${input.lessonWhen}.`} logoUrl={logoUrl} footer={footer}>
      <EmailHeading>You have a new lesson.</EmailHeading>
      <Text style={templateStyles.copy}>Hey {input.firstName}! <strong>{input.courseName}</strong> is yours to teach.</Text>
      <EmailCard title={input.courseName} rows={[{ label: 'When', value: input.lessonWhen }]} />
      <EmailButton href={input.courseUrl}>Open the lesson</EmailButton>
      <KaviSignOff line="See you there!" />
    </BrandedLayout>
  }
  const heading = input.courseCount && input.courseCount > 1
    ? `You're now teaching ${input.courseCount} courses: ${input.courseName}`
    : `You're now teaching ${input.courseName}`
  return <BrandedLayout preview={`${heading}.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>{heading}</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.firstName}! {input.courseCount && input.courseCount > 1 ? 'These courses have' : 'This course has'} been added to your teaching list.</Text>
    <EmailCard title={input.courseName} rows={[{ label: 'Upcoming lessons', value: String(input.lessonCount) }]} />
    <EmailButton href={input.courseUrl}>Open the course</EmailButton>
    <KaviSignOff />
  </BrandedLayout>
}

export function CourseTutorChangedEmail({ logoUrl, footer, ...input }: CourseTutorChangedEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.tutorName} is now your tutor for ${input.courseName}.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading>You have a new tutor.</EmailHeading>
    <Text style={templateStyles.copy}>Hey {input.firstName}! {input.tutorName} is now your tutor for <strong>{input.courseName}</strong>.</Text>
    <EmailButton href={input.courseUrl}>Open the course</EmailButton>
    <KaviSignOff />
  </BrandedLayout>
}
