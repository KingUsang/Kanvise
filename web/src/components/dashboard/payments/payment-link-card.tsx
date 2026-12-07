'use client'

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, Eye, MessageCircle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button, LinkButton } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useActiveAccountId } from '@/lib/account-preference'
import { closePaymentLink, fetchPaidBadge, fetchTargetLinks, paymentTargetKeys, whatsappShareUrl, type PaymentTarget } from '@/lib/payments-api'
import { LinkStatus } from './payments-view'

/** What an agency tutor sees: a chip that says the lesson or course is paid. No payer, no money received, no link. */
export function PaidChip({ target }: { target: PaymentTarget }) {
  const accountId = useActiveAccountId()
  const badge = useQuery({ queryKey: paymentTargetKeys.badge(accountId, target), queryFn: () => fetchPaidBadge(target), staleTime: 60_000 })
  if (!badge.data?.paid) return null
  return <Badge tone="info">Paid · {badge.data.price}</Badge>
}

/**
 * The Payment link card in the side column of a lesson or course (22 PAY-12).
 * Owners and agency admins only. It stays out of the way when no link exists:
 * links are made in the New lesson and New course wizards.
 */
export function PaymentLinkCard({ target }: { target: PaymentTarget }) {
  const accountId = useActiveAccountId()
  const queryClient = useQueryClient()
  const links = useQuery({ queryKey: paymentTargetKeys.links(accountId, target), queryFn: () => fetchTargetLinks(target) })
  const [copied, setCopied] = useState<string | null>(null)
  const [closing, setClosing] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  const list = links.data ?? []
  if (links.isPending || list.length === 0) return null
  // A secondary card: when it cannot load it stays out of the way instead of competing with the page's own errors.
  if (links.isError) return null

  async function copy(url: string, id: string) {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(id)
      window.setTimeout(() => setCopied(null), 2000)
    } catch {
      setFailure("We couldn't copy the link. Open it and copy it from the address bar.")
    }
  }

  async function close(id: string) {
    setClosing(id)
    setFailure(null)
    try {
      await closePaymentLink(id)
      await queryClient.invalidateQueries({ queryKey: ['payments', accountId ?? null] })
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "We couldn't close the link. Try again.")
    } finally {
      setClosing(null)
    }
  }

  const summary = (status: string, paid: number, seatsLeft: number | null) => {
    if (paid > 0 && target.lessonId) return 'Paid'
    if (seatsLeft != null && target.courseId) return `${paid} paid · ${seatsLeft} seats left`
    return status === 'active' ? 'Waiting for payment' : ''
  }

  return (
    <Card aria-labelledby="payment-link-title" className="space-y-3">
      <h2 id="payment-link-title" className="text-dashboard-section-title font-medium text-dashboard-foreground">Payment link</h2>
      <ul className="space-y-4">
        {list.map((link) => (
          <li key={link.id} className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-dashboard-foreground">{link.price.display}</span>
              <LinkStatus status={link.status} />
              <span className="text-dashboard-small text-dashboard-muted">{summary(link.status, link.paid_count, link.seats_left)}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <LinkButton variant="outline" href={link.url} target="_blank" rel="noopener noreferrer" icon={<Eye aria-hidden="true" className="size-4" />}>Preview</LinkButton>
              <Button variant="outline" onClick={() => void copy(link.url, link.id)} icon={copied === link.id ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}>{copied === link.id ? 'Copied' : 'Copy link'}</Button>
              <LinkButton variant="outline" href={whatsappShareUrl(`${link.title}: pay ${link.price.display} here ${link.url}`)} target="_blank" rel="noopener noreferrer" icon={<MessageCircle aria-hidden="true" className="size-4" />}>WhatsApp</LinkButton>
              {link.status === 'active' ? <Button variant="quiet" disabled={closing === link.id} onClick={() => void close(link.id)}>Close link</Button> : null}
            </div>
          </li>
        ))}
      </ul>
      {failure ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{failure}</p> : null}
    </Card>
  )
}
