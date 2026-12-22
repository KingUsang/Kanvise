import {
  Body,
  Container,
  Head,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from '@react-email/components'
import type { ReactNode } from 'react'
import type { EmailFooter } from '../footer'

type BrandedLayoutProps = {
  preview: string
  logoUrl: string
  /** Required: why an essential email was sent, or its unsubscribe link (18 NTF-04). */
  footer: EmailFooter
  children: ReactNode
}

export function BrandedLayout({ preview, logoUrl, footer, children }: BrandedLayoutProps) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={styles.body}>
        <Container style={styles.container}>
          <Section style={styles.header}>
            <Img src={logoUrl} width="54" height="49" alt="Kanvise" style={styles.logo} />
            <Text style={styles.wordmark}>Kanvise</Text>
          </Section>
          <Section style={styles.content}>{children}</Section>
          <Hr style={styles.rule} />
          <Text style={styles.help}>Need help? <Link href="mailto:hello@kanvise.com" style={styles.footerLink}>hello@kanvise.com</Link></Text>
          {footer.kind === 'essential'
            ? <Text style={styles.footer}>{footer.reason}</Text>
            : <Text style={styles.footer}>
              Don&apos;t want these emails? <Link href={footer.unsubscribeUrl} style={styles.footerLink}>Unsubscribe</Link>
            </Text>}
        </Container>
      </Body>
    </Html>
  )
}

const styles = {
  body: {
    backgroundColor: '#F7F5F2',
    color: '#3C3027',
    fontFamily: 'Arial, Helvetica, sans-serif',
    margin: 0,
    padding: '32px 12px',
  },
  container: {
    backgroundColor: '#FFFFFF',
    border: '1px solid #E3DED5',
    borderRadius: '16px',
    margin: '0 auto',
    maxWidth: '600px',
    overflow: 'hidden',
  },
  header: {
    backgroundColor: '#F1EFEA',
    padding: '24px 36px',
  },
  logo: { display: 'inline-block', verticalAlign: 'middle' },
  wordmark: {
    color: '#322B7A',
    display: 'inline-block',
    fontSize: '20px',
    fontWeight: 700,
    margin: '0 0 0 12px',
    verticalAlign: 'middle',
  },
  content: { padding: '38px 36px 28px' },
  rule: { borderColor: '#E3DED5', margin: '0 36px' },
  help: {
    color: '#5F5964',
    fontSize: '13px',
    lineHeight: '20px',
    margin: 0,
    padding: '22px 36px 0',
    textAlign: 'center' as const,
  },
  footer: {
    color: '#77727F',
    fontSize: '12px',
    lineHeight: '18px',
    margin: 0,
    padding: '10px 36px 28px',
    textAlign: 'center' as const,
  },
  footerLink: { color: '#77727F', textDecoration: 'underline' },
}
