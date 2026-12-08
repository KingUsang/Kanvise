'use client'

import { useState } from 'react'
import { Check, Copy, MessageCircle } from 'lucide-react'
import { Button, LinkButton } from '@/components/ui/button'
import { fieldControlClassName } from '@/components/ui/field'
import type { BookingPages } from '@/lib/booking-pages-api'
import { whatsappShareUrl } from '@/lib/payments-api'
import { toast } from '@/lib/toast'

export type WhoPicks = 'me' | 'student'

/** The first question of New lesson. "I do" schedules a lesson; "The student" makes a booking link. */
export function WhoPicksSwitch({ value, onChange }: { value: WhoPicks; onChange: (value: WhoPicks) => void }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium text-dashboard-foreground">Who picks the time?</legend>
      <div className="relative mt-2 grid grid-cols-2 rounded-dashboard-control border border-dashboard-outline p-1">
        <span aria-hidden="true" className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-dashboard-control bg-dashboard-entity-lesson-tint transition-transform duration-200 motion-reduce:transition-none ${value === 'student' ? 'translate-x-full' : ''}`} />
        {([['me', 'I do'], ['student', 'The student']] as const).map(([id, label]) => (
          <label key={id} className={`relative flex min-h-11 cursor-pointer items-center justify-center rounded-dashboard-control text-sm font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-dashboard-focus ${value === id ? 'text-dashboard-primary' : 'text-dashboard-muted hover:text-dashboard-foreground'}`}>
            <input type="radio" name="who-picks" className="sr-only" checked={value === id} onChange={() => onChange(id)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function BookingTimesNote({ hours, tutorName }: { hours?: BookingPages['hours']; /** Set when the link is for another tutor. */ tutorName?: string }) {
  if (tutorName) {
    return (
      <p className="rounded-dashboard-control bg-[#f4f3fa] px-3 py-2.5 text-dashboard-small text-dashboard-muted">
        They pick from {tutorName}&apos;s free hours (Monday to Saturday, 9am to 6pm until changed).<br />Each booking makes a new lesson.
      </p>
    )
  }
  return (
    <p className="rounded-dashboard-control bg-[#f4f3fa] px-3 py-2.5 text-dashboard-small text-dashboard-muted">
      {hours === 'default' ? 'They pick from Monday to Saturday, 9am to 6pm. ' : 'They pick from your free hours. '}
      <a href="/dashboard/settings?section=availability" target="_blank" rel="noopener noreferrer" className="font-medium text-dashboard-primary underline">Edit hours</a>
      <br />Each booking makes a new lesson.
    </p>
  )
}

export function BookingLinkReady({ url, title, onDone }: { url: string; title: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.info("We couldn't copy the link. Select it and copy it by hand.")
    }
  }
  return (
    <div className="animate-dashboard-status-in space-y-4">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="animate-dashboard-pop inline-flex size-10 items-center justify-center rounded-full bg-dashboard-success-surface text-dashboard-success"><Check className="size-5" /></span>
        <div>
          <h3 className="text-dashboard-section-title font-medium text-dashboard-foreground">Your link is ready</h3>
          <p className="text-dashboard-small text-dashboard-muted">Send it to anyone who wants {title}.</p>
        </div>
      </div>
      <input readOnly aria-label="Booking link" value={url} onFocus={(event) => event.currentTarget.select()} className={`${fieldControlClassName} min-h-11 w-full text-dashboard-small`} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void copy()} className="flex-1">
          {copied ? <Check aria-hidden="true" className="animate-dashboard-pop size-4" /> : <Copy aria-hidden="true" className="size-4" />}{copied ? 'Copied' : 'Copy link'}
        </Button>
        <LinkButton href={whatsappShareUrl(`Book a time with me: ${url}`)} variant="outline" target="_blank" rel="noopener noreferrer" className="flex-1"><MessageCircle aria-hidden="true" className="size-4" />WhatsApp</LinkButton>
      </div>
      <p className="sr-only" role="status">{copied ? 'Link copied' : ''}</p>
      <Button variant="outline" icon={false} className="w-full" onClick={onDone}>Done</Button>
    </div>
  )
}
