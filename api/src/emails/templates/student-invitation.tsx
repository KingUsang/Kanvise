import { Button, Text } from '@react-email/components'
import { BrandedLayout } from './branded-layout'
import { formatLongEmailDay, type EmailChrome } from './shared'

export function StudentInvitationEmail({ inviteUrl, invitedByName, schoolName, programmeName, expiresAt, logoUrl, footer, timeZone }: EmailChrome & {
  inviteUrl: string
  invitedByName: string
  schoolName: string
  programmeName: string
  expiresAt: string
}) {
  const expiry = formatLongEmailDay(expiresAt, timeZone)
  return <BrandedLayout preview={`${invitedByName} has invited you to Kanvise.`} logoUrl={logoUrl} footer={footer}>
    <Text style={copy}>Hey! Kavi here.</Text>
    <Text style={copy}><strong>{invitedByName} has invited you to Kanvise.</strong></Text>
    <Text style={copy}>You'll see your lessons, homework and what {invitedByName} says after each lesson. You can reopen this same link if setup is interrupted.</Text>
    <Button href={inviteUrl} style={button}>Accept invitation</Button>
    <Text style={small}>This invitation expires on {expiry}.</Text>
    <Text style={small}>If the button does not work, copy and paste this link into your browser:<br />{inviteUrl}</Text>
  </BrandedLayout>
}

const copy = { color: '#3C3027', fontSize: '16px', lineHeight: '26px', margin: '0 0 16px' }
const button = { backgroundColor: '#C26627', borderRadius: '10px', color: '#FFFFFF', display: 'inline-block', fontSize: '15px', fontWeight: 700, margin: '14px 0 20px', padding: '14px 24px', textDecoration: 'none' }
const small = { color: '#5F5964', fontSize: '12px', lineHeight: '19px', margin: '0 0 14px', overflowWrap: 'anywhere' as const }
