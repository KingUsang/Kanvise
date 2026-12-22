import { Button, Heading, Section, Text } from '@react-email/components'
import type { ReactNode } from 'react'
import { formatEmailDateTime } from '../format-email-time'
import type { EmailFooter } from '../footer'

export { formatEmailDateTime }

/** What every template gets besides its own input (18 NTF-04). */
export type EmailChrome = {
  logoUrl: string
  footer: EmailFooter
  /** The account's timezone: every time in the email is written in it. */
  timeZone: string
}

export const templateStyles = {
  eyebrow: { color: '#C26627', fontSize: '13px', fontWeight: 700, margin: '0 0 10px' },
  heading: { color: '#322B7A', fontSize: '28px', lineHeight: '36px', margin: '0 0 20px' },
  copy: { color: '#3C3027', fontSize: '16px', lineHeight: '26px', margin: '0 0 16px' },
  button: { backgroundColor: '#C26627', borderRadius: '10px', color: '#FFFFFF', display: 'inline-block', fontSize: '15px', fontWeight: 700, margin: '14px 0 20px', padding: '14px 24px', textDecoration: 'none' },
  detail: { color: '#5F5964', fontSize: '14px', lineHeight: '22px', margin: '0 0 8px' },
  note: { color: '#77727F', fontSize: '12px', lineHeight: '19px', margin: '8px 0 0' },
}

/** The headline inside the email (archived email spec: a short headline, not the subject again). The eyebrow is optional, in sentence case. */
export function EmailHeading({ eyebrow, children }: { eyebrow?: string; children: ReactNode }) {
  return <>{eyebrow ? <Text style={templateStyles.eyebrow}>{eyebrow}</Text> : null}<Heading as="h1" style={templateStyles.heading}>{children}</Heading></>
}

export type CardRow = { label: string; value: ReactNode; was?: ReactNode }

/**
 * The card under the hook: a lesson, homework, payment or result in a few labelled lines. A row with `was` shows the
 * old value struck through above the new one (a moved lesson). Tone 'quiet' is for a cancellation, with no colour.
 */
export function EmailCard({ title, rows, tone = 'brand' }: { title?: ReactNode; rows: CardRow[]; tone?: 'brand' | 'quiet' }) {
  return <Section style={{ ...cardStyles.card, borderLeft: `4px solid ${tone === 'quiet' ? '#B9B3AA' : '#C26627'}` }}>
    {title ? <Text style={cardStyles.title}>{title}</Text> : null}
    {rows.map((row, index) => <Text key={index} style={cardStyles.row}>
      <span style={cardStyles.label}>{row.label}</span><br />
      {row.was ? <><span style={cardStyles.was}>{row.was}</span><br /></> : null}
      <span style={cardStyles.value}>{row.value}</span>
    </Text>)}
  </Section>
}

/** A "Course" row, left out when there is no course or it only repeats the title (a one-off lesson). */
export function courseRow(courseName: string | null | undefined, title: string): CardRow[] {
  const name = (courseName || '').trim()
  return name && name !== title.trim() ? [{ label: 'Course', value: name }] : []
}

/** Kavi's sign-off (archived email spec). The line above it is optional. */
export function KaviSignOff({ line, heart = true }: { line?: ReactNode; heart?: boolean }) {
  return <>{line ? <Text style={templateStyles.copy}>{line}</Text> : null}<Text style={cardStyles.signOff}>Kavi{heart ? ' 💛' : ''}</Text></>
}

const cardStyles = {
  card: { backgroundColor: '#F7F5F2', borderRadius: '12px', margin: '6px 0 18px', padding: '16px 20px' },
  title: { color: '#322B7A', fontSize: '17px', fontWeight: 700, lineHeight: '24px', margin: '0 0 10px' },
  row: { fontSize: '15px', lineHeight: '22px', margin: '0 0 10px' },
  label: { color: '#77727F', fontSize: '12px' },
  value: { color: '#3C3027', fontWeight: 700 },
  was: { color: '#77727F', textDecoration: 'line-through' },
  signOff: { color: '#322B7A', fontSize: '16px', fontWeight: 700, margin: '4px 0 0' },
}

export function EmailButton({ href, children }: { href: string; children: ReactNode }) {
  return <Button href={href} style={templateStyles.button}>{children}</Button>
}

/** '28 November 2026 at 4:00 pm' in the given zone (payment receipts keep this style). */
export function formatLongEmailDate(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-NG', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(value))
}

/** '28 November 2026' in the given zone, for invitation expiry dates. */
export function formatLongEmailDay(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-NG', { dateStyle: 'long', timeZone }).format(new Date(value))
}

