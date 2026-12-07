'use client'

import { useState } from 'react'
import { Check, Copy, Eye, Mail, MessageCircle } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button, LinkButton } from '@/components/ui/button'
import { fieldControlClassName } from '@/components/ui/field'
import { sendPaymentLink, whatsappShareUrl, type PaymentLink } from '@/lib/payments-api'

/**
 * After something paid is created: the link to share. Copy, email and WhatsApp
 * are all here, so the tutor never has to find the link again to send it.
 * If the link itself could not be made, the lesson or course still exists and
 * "Try again" only makes the link.
 */
export function PaymentLinkSuccess({ heading, link, emailed, failure, onRetry, retrying, viewHref, onDone, shareMessage }: {
  heading: string
  link: PaymentLink | null
  emailed: boolean
  failure: string | null
  onRetry: () => void
  retrying: boolean
  viewHref?: string
  onDone: () => void
  /** The WhatsApp text, without the link. */
  shareMessage: string
}) {
  const [copied, setCopied] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(emailed ? link?.client_email ?? null : null)
  const [emailing, setEmailing] = useState(false)
  const [emailFailure, setEmailFailure] = useState<string | null>(null)
  const [askEmail, setAskEmail] = useState(false)
  const [email, setEmail] = useState('')

  async function copy() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link.url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setEmailFailure('Copy failed. Select the link and copy it.')
    }
  }

  async function send(to?: string) {
    if (!link) return
    setEmailing(true)
    setEmailFailure(null)
    try {
      const result = await sendPaymentLink(link.id, to ? { email: to } : {})
      setSentTo(result.sent_to)
      setAskEmail(false)
    } catch (error) {
      setEmailFailure(error instanceof Error ? error.message : "We couldn't send the email. Copy the link and send it yourself.")
    } finally {
      setEmailing(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="inline-flex size-10 items-center justify-center rounded-full bg-dashboard-success-surface text-dashboard-success"><Check className="size-5" /></span>
        <h3 className="text-dashboard-section-title font-medium text-dashboard-foreground">{heading}</h3>
      </div>

      {failure ? (
        <Alert role="alert">
          <p>{failure}</p>
          <Button className="mt-2" variant="outline" onClick={onRetry} disabled={retrying}>{retrying ? 'Making the link…' : 'Try again'}</Button>
        </Alert>
      ) : link ? (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="payment-link-url" className="block text-sm font-normal text-dashboard-foreground">Payment link · {link.price.display}</label>
            <div className="flex gap-2">
              <input id="payment-link-url" readOnly className={fieldControlClassName} value={link.url} onFocus={(event) => event.currentTarget.select()} />
              <Button onClick={() => void copy()} aria-label={copied ? 'Link copied' : 'Copy link'} className="shrink-0">
                {copied ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}{copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
            <p className="sr-only" role="status">{copied ? 'Link copied' : ''}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <LinkButton href={link.url} variant="outline" target="_blank" rel="noopener noreferrer"><Eye aria-hidden="true" className="size-4" />Preview</LinkButton>
            {sentTo ? (
              <span className="inline-flex min-h-11 items-center gap-1.5 text-dashboard-small text-dashboard-foreground"><Mail aria-hidden="true" className="size-4" />Sent to {sentTo} ✓</span>
            ) : link.client_email ? (
              <Button variant="outline" onClick={() => void send()} disabled={emailing}><Mail aria-hidden="true" className="size-4" />{emailing ? 'Sending…' : 'Send by email'}</Button>
            ) : (
              <Button variant="outline" onClick={() => setAskEmail((current) => !current)}><Mail aria-hidden="true" className="size-4" />Send by email</Button>
            )}
            <LinkButton href={whatsappShareUrl(`${shareMessage} ${link.url}`)} variant="outline" target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" className="size-4" />Share on WhatsApp</LinkButton>
          </div>

          {askEmail ? (
            <div className="flex gap-2">
              <input type="email" inputMode="email" aria-label="Client email" placeholder="client@example.com" className={fieldControlClassName} value={email} onChange={(event) => setEmail(event.target.value)} data-autofocus="" />
              <Button onClick={() => void send(email.trim())} disabled={emailing || !email.trim()}>{emailing ? 'Sending…' : 'Send'}</Button>
            </div>
          ) : null}
          {emailFailure ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{emailFailure}</p> : null}
        </div>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2">
        {viewHref ? <LinkButton href={viewHref} variant="outline">View</LinkButton> : null}
        <Button onClick={onDone}>Done</Button>
      </div>
    </div>
  )
}
