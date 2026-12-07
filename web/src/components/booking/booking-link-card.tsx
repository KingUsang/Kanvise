'use client'

import { useState } from 'react'
import { CalendarDays, CalendarSync, Check, Clock, Copy, ExternalLink, Link2, MessageCircle } from 'lucide-react'
import { Button, actionControlClassName } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { lengthLabel } from './format'

/** Where students' free times come from. It is advice, never a block. */
export type Readiness = { source: 'default' } | { source: 'own' } | { source: 'calendly'; eventName: string }

function SourceRow({ icon: Icon, title, detail, action, onClick, connected = false }: {
  icon: typeof Clock
  title: string
  detail: string
  action: string
  onClick: () => void
  connected?: boolean
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-5 py-3.5 sm:flex-nowrap">
      <span aria-hidden="true" className={`flex size-9 shrink-0 items-center justify-center rounded-full ${connected ? 'bg-dashboard-success-surface text-dashboard-success' : 'bg-dashboard-surface text-dashboard-entity-lesson'}`}><Icon className="size-4" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-dashboard-foreground">{title}</p>
        <p className="text-dashboard-small text-dashboard-muted">{detail}</p>
      </div>
      <div className="w-full pl-12 sm:w-auto sm:pl-0">
        <Button variant="outline" icon={false} onClick={onClick}>{action}</Button>
      </div>
    </div>
  )
}

/** The strip under a booking link: where the times come from, and how to improve them. */
export function BookingReadiness({ readiness, onSetHours, onConnectCalendly }: { readiness: Readiness; onSetHours: () => void; onConnectCalendly?: () => void }) {
  return (
    <div className="divide-y divide-[#dedbec] border-t border-[#dedbec] bg-[#f4f3fa]">
      {readiness.source === 'default' ? (
        <>
          <SourceRow icon={Clock} title="Open Mon to Sat, 9am to 6pm" detail="We set these to get you started." action="Change hours" onClick={onSetHours} />
          {onConnectCalendly ? <SourceRow icon={CalendarSync} title="Already use Calendly?" detail="Sync it, and bookings show in both places." action="Connect Calendly" onClick={onConnectCalendly} /> : null}
        </>
      ) : readiness.source === 'own' ? (
        <SourceRow icon={Clock} title="Students book within your hours" detail="Times when you have a lesson are hidden." action="Change hours" onClick={onSetHours} />
      ) : (
        <SourceRow icon={Check} connected title="In sync with your Calendly" detail={`Using your “${readiness.eventName}” event`} action="Change event" onClick={onConnectCalendly ?? onSetHours} />
      )}
    </div>
  )
}

export function BookingLinkCard({ title, durationMinutes, priceLabel, url, readiness, onSetHours, onConnectCalendly, justCreated = false, active = true, onToggle }: {
  title: string
  durationMinutes: number
  priceLabel?: string | null
  url: string
  /** Left out on every card but the first, so the advice is said once. */
  readiness?: Readiness
  onSetHours: () => void
  onConnectCalendly?: () => void
  justCreated?: boolean
  active?: boolean
  /** Turns the link off or on again. */
  onToggle?: () => void
}) {
  const [copied, setCopied] = useState(justCreated)
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  return (
    <Card padding="none" className="animate-dashboard-chip-in overflow-hidden">
      <div className="space-y-4 p-5">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-dashboard-entity-lesson-tint text-dashboard-entity-lesson"><CalendarDays className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <h3 className="font-medium text-dashboard-foreground">{title}</h3>
            <p className="text-dashboard-small text-dashboard-muted">{lengthLabel(durationMinutes)} · {priceLabel || 'Free'}{active ? '' : ' · Turned off'}</p>
          </div>
          {onToggle ? <Button variant={active ? 'quiet' : 'outline'} icon={false} onClick={onToggle}>{active ? 'Turn off' : 'Turn on'}</Button> : null}
        </div>
        {active ? (
          <>
        <p className="flex items-center gap-2 rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface-subtle px-3 py-2.5 text-sm text-dashboard-foreground">
          <Link2 aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{url.replace(/^https?:\/\//, '')}</span>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button fullWidthMobile onClick={() => void copy()} icon={copied ? <Check aria-hidden="true" className="animate-dashboard-pop size-4" /> : <Copy aria-hidden="true" className="size-4" />}>{copied ? 'Link copied' : 'Copy link'}</Button>
          <a href={`https://wa.me/?text=${encodeURIComponent(`Book a time with me: ${url}`)}`} target="_blank" rel="noreferrer" className={actionControlClassName({ variant: 'outline', className: 'flex-1 sm:flex-none' })}><MessageCircle aria-hidden="true" className="size-4" />WhatsApp</a>
          <a href={url} target="_blank" rel="noreferrer" className={actionControlClassName({ variant: 'quiet', className: 'flex-1 sm:flex-none' })}><ExternalLink aria-hidden="true" className="size-4" />Preview</a>
        </div>
          </>
        ) : null}
      </div>
      {readiness ? <BookingReadiness readiness={readiness} onSetHours={onSetHours} onConnectCalendly={onConnectCalendly} /> : null}
    </Card>
  )
}
