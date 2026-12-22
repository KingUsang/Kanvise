import { Button, Heading, Text } from '@react-email/components'
import { BrandedLayout } from './branded-layout'
import { formatLongEmailDay, type EmailChrome } from './shared'

export type TutorInvitationProps = EmailChrome & {
  inviteUrl: string
  invitedByName: string
  schoolName: string
  expiresAt: string
  role?: 'tutor' | 'admin'
}

export function TutorInvitationEmail({
  inviteUrl,
  invitedByName,
  schoolName,
  expiresAt,
  role,
  logoUrl,
  footer,
  timeZone,
}: TutorInvitationProps) {
  const expiry = formatLongEmailDay(expiresAt, timeZone)

  return (
    <BrandedLayout
      preview={`${invitedByName} invited you to ${schoolName} on Kanvise. 👀`}
      logoUrl={logoUrl}
      footer={footer}
    >
      <Text style={styles.copy}>Hey!</Text>
      <Text style={styles.copy}>
        Kavi here. {invitedByName} has invited you to {role === 'admin' ? 'help run' : 'teach at'} <strong>{schoolName}</strong> on Kanvise.
      </Text>
      <Text style={styles.copy}>
        {role === 'admin'
          ? "Once you accept, you'll be able to manage the agency's courses, lessons, tutors and students."
          : "Once you accept, you'll see the lessons and students you teach there, and your teaching tools."}
      </Text>
      <Text style={styles.copy}>
        Hit the button below to accept.
      </Text>
      <Button href={inviteUrl} style={styles.button}>Accept invitation →</Button>
      <Text style={styles.expiry}>This link expires on {expiry}.</Text>
      <Text style={styles.fallback}>
        If the button does not work, copy and paste this link into your browser:<br />
        {inviteUrl}
      </Text>
      <Text style={styles.copy}>See you inside. 👀</Text>
      <Text style={styles.signature}>Kavi 💛</Text>
    </BrandedLayout>
  )
}

const styles = {
  eyebrow: {
    color: '#C26627',
    fontSize: '12px',
    fontWeight: 700,
    letterSpacing: '1.5px',
    margin: '0 0 12px',
  },
  heading: {
    color: '#322B7A',
    fontSize: '30px',
    lineHeight: '38px',
    margin: '0 0 20px',
  },
  copy: { color: '#3C3027', fontSize: '16px', lineHeight: '26px', margin: '0 0 16px' },
  button: {
    backgroundColor: '#C26627',
    borderRadius: '10px',
    color: '#FFFFFF',
    display: 'inline-block',
    fontSize: '15px',
    fontWeight: 700,
    margin: '14px 0 20px',
    padding: '14px 24px',
    textDecoration: 'none',
  },
  expiry: { color: '#5F5964', fontSize: '13px', lineHeight: '20px', margin: '0 0 20px' },
  fallback: {
    color: '#77727F',
    fontSize: '11px',
    lineHeight: '18px',
    margin: 0,
    overflowWrap: 'anywhere' as const,
  },
  signature: { color: '#3C3027', fontSize: '16px', lineHeight: '26px', margin: '20px 0 0', fontWeight: 'bold' },
}
