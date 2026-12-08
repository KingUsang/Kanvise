'use client'

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { CalendarPlus, Check, Copy, Link2, Plus } from 'lucide-react'
import { BookingLinkCard } from '@/components/booking/booking-link-card'
import { lengthLabel } from '@/components/booking/format'
import { NewBookingLinkSheet, type NewBookingLink } from '@/components/booking/new-booking-link-sheet'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useActiveAccountId } from '@/lib/account-preference'
import { bookingPageKeys, createBookingPage, fetchBookingPages, setBookingPageActive, type BookingPage } from '@/lib/booking-pages-api'
import { useDashboardSession } from '@/lib/dashboard-session'
import { toast } from '@/lib/toast'

const HOURS_HREF = '/dashboard/settings?section=availability'

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** One line on the Lessons page: the link and a way to copy it. */
function CompactLink({ page }: { page: BookingPage }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-dashboard-panel border border-[#dedbec] bg-[#f4f3fa] px-4 py-3">
      <Link2 aria-hidden="true" className="size-4 shrink-0 text-dashboard-entity-lesson" />
      <p className="min-w-0 flex-1 text-sm text-dashboard-foreground">
        <span className="font-medium">{page.title}</span>
        <span className="text-dashboard-muted"> · {lengthLabel(page.duration_minutes)} · {page.price || 'Free'}</span>
      </p>
      <Button variant="outline" onClick={() => void copyText(page.url).then(setCopied)} icon={copied ? <Check aria-hidden="true" className="animate-dashboard-pop size-4" /> : <Copy aria-hidden="true" className="size-4" />}>{copied ? 'Link copied' : 'Copy link'}</Button>
    </div>
  )
}

/**
 * The signed-in person's booking links, on Home and (compact) on Lessons. It is
 * an extra: while loading or if it fails, the page shows without it.
 */
export function BookingLinks({ compact = false }: { compact?: boolean }) {
  const router = useRouter()
  const accountId = useActiveAccountId()
  const session = useDashboardSession().data
  const userId = session?.user?.id
  const canCharge = Boolean(session?.capabilities?.isAdmin)
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: bookingPageKeys.list(accountId), queryFn: fetchBookingPages, retry: false, staleTime: 60_000 })
  const [creating, setCreating] = useState(false)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [created, setCreated] = useState<{ id: string; copied: boolean } | null>(null)

  if (!query.data?.pages) return null
  // An admin's list holds the whole account's links; this card is about their own.
  const mine = query.data.pages.filter((page) => page.tutor_id === userId)
  const refresh = () => queryClient.invalidateQueries({ queryKey: bookingPageKeys.all })

  async function create(link: NewBookingLink) {
    setPending(true)
    setFailure(null)
    try {
      const page = await createBookingPage({ title: link.title, duration_minutes: link.durationMinutes, ...(link.price !== null ? { price: link.price, currency: link.currency } : {}) })
      setCreated({ id: page.id, copied: await copyText(page.url) })
      await refresh()
      setCreating(false)
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "We couldn't make the booking link. Try again.")
    } finally {
      setPending(false)
    }
  }

  async function toggle(page: BookingPage) {
    try {
      await setBookingPageActive(page.id, !page.active)
      await refresh()
      toast.success(page.active ? 'Link turned off.' : 'Link turned on.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "We couldn't change the booking link. Try again.")
    }
  }

  const open = () => { setFailure(null); setCreating(true) }
  const sheet = creating ? <NewBookingLinkSheet open onClose={() => setCreating(false)} onCreate={(link) => void create(link)} canCharge={canCharge} pending={pending} failure={failure} /> : null
  const firstActive = mine.find((page) => page.active)

  if (compact) {
    return firstActive ? <CompactLink page={firstActive} /> : null
  }

  return (
    <section aria-label="Booking links" className="space-y-3">
      {mine.length === 0 ? (
        <Card className="animate-dashboard-chip-in flex flex-wrap items-center gap-4 border-[#dedbec] bg-[#f4f3fa]">
          <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-dashboard-surface text-dashboard-entity-lesson"><CalendarPlus className="size-5" /></span>
          <div className="min-w-48 flex-1">
            <h2 className="font-medium text-dashboard-foreground">Let students book a lesson with you</h2>
            <p className="text-dashboard-small text-dashboard-muted">Share one link. They pick a time, no account needed.</p>
          </div>
          <Button fullWidthMobile icon={<Plus aria-hidden="true" className="size-4" />} onClick={open}>New booking link</Button>
        </Card>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">Booking links</h2>
            <Button variant="outline" icon={<Plus aria-hidden="true" className="size-4" />} onClick={open}>New link</Button>
          </div>
          <div className="grid items-start gap-3 lg:grid-cols-2">
            {mine.map((page, at) => (
              <BookingLinkCard key={`${page.id}:${created?.id === page.id}`} title={page.title} durationMinutes={page.duration_minutes} priceLabel={page.price} url={page.url}
                active={page.active} onToggle={() => void toggle(page)} justCreated={created?.id === page.id && created.copied}
                readiness={at === 0 ? { source: query.data.hours } : undefined} onSetHours={() => router.push(HOURS_HREF)} />
            ))}
          </div>
        </>
      )}
      {sheet}
    </section>
  )
}
