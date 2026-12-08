import { Text } from '@react-email/components'
import type {
  AccountAccessRemovedEmailInput,
  CourseAssignedEmailInput,
  CourseTutorChangedEmailInput,
  StudentInvitationReminderEmailInput,
} from '../types'
import { BrandedLayout } from './branded-layout'
import { EmailButton, EmailHeading, templateStyles, type EmailChrome } from './shared'

export function StudentInvitationReminderEmail({ logoUrl, footer, ...input }: StudentInvitationReminderEmailInput & EmailChrome) {
  return <BrandedLayout preview={`Reminder: ${input.invitedByName} has invited you to Kanvise.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading eyebrow="INVITATION REMINDER">Your invitation is still waiting</EmailHeading>
    <Text style={templateStyles.copy}>Your invitation from {input.invitedByName} to join Kanvise has not been accepted yet.</Text>
    <EmailButton href={input.inviteUrl}>Accept invitation</EmailButton>
    <Text style={templateStyles.note}>This invitation expires on {input.expiresAt}.</Text>
  </BrandedLayout>
}

export function AccountAccessRemovedEmail({ logoUrl, footer, ...input }: AccountAccessRemovedEmailInput & EmailChrome) {
  return <BrandedLayout preview={`You no longer have access to ${input.schoolName}.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading eyebrow="ACCOUNT ACCESS">Access changed</EmailHeading>
    <Text style={templateStyles.copy}>Hi {input.firstName}, you no longer have access to {input.schoolName} on Kanvise.</Text>
    <Text style={templateStyles.copy}>Your other Kanvise accounts are not affected.</Text>
  </BrandedLayout>
}

export function CourseAssignedEmail({ logoUrl, footer, ...input }: CourseAssignedEmailInput & EmailChrome) {
  if (input.lessonWhen) {
    return <BrandedLayout preview={`${input.courseName}, ${input.lessonWhen}.`} logoUrl={logoUrl} footer={footer}>
      <EmailHeading eyebrow="NEW LESSON">You have a new lesson</EmailHeading>
      <Text style={templateStyles.copy}>Hi {input.firstName}, <strong>{input.courseName}</strong> has been added to your lessons.</Text>
      <Text style={templateStyles.detail}><strong>When:</strong> {input.lessonWhen}</Text>
      <EmailButton href={input.courseUrl}>Open the lesson</EmailButton>
    </BrandedLayout>
  }
  const heading = input.courseCount && input.courseCount > 1
    ? `You're now teaching ${input.courseCount} courses: ${input.courseName}`
    : `You're now teaching ${input.courseName}`
  return <BrandedLayout preview={`${heading}.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading eyebrow="NEW COURSE">{heading}</EmailHeading>
    <Text style={templateStyles.copy}>Hi {input.firstName}, this course has been added to your teaching list.</Text>
    <Text style={templateStyles.detail}><strong>Upcoming lessons:</strong> {input.lessonCount}</Text>
    <EmailButton href={input.courseUrl}>Open the course</EmailButton>
  </BrandedLayout>
}

export function CourseTutorChangedEmail({ logoUrl, footer, ...input }: CourseTutorChangedEmailInput & EmailChrome) {
  return <BrandedLayout preview={`${input.tutorName} is now your tutor for ${input.courseName}.`} logoUrl={logoUrl} footer={footer}>
    <EmailHeading eyebrow="YOUR TUTOR">New tutor for {input.courseName}</EmailHeading>
    <Text style={templateStyles.copy}>Hi {input.firstName}, {input.tutorName} is now your tutor for {input.courseName}.</Text>
    <EmailButton href={input.courseUrl}>Open the course</EmailButton>
  </BrandedLayout>
}
