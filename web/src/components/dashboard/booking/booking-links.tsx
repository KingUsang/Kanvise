'use client'

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { CalendarPlus, Check, Copy, Link2, Plus } from 'lucide-react'
import { BookingLinkCard } from '@/components/booking/booking-link-card'
import { lengthLabel } from '@/components/booking/format'
import { Button, LinkButton } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useActiveAccountId } from '@/lib/account-preference'
import { bookingPageKeys, fetchBookingPages, setBookingPageActive, type BookingPage } from '@/lib/booking-pages-api'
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

/** Where Home sends someone who has no link yet. */
const NEW_LINK_HREF = '/dashboard/lessons?view=links&new=1&who=student'

/** One line on Home: the main link and a way to copy it. */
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
 * The signed-in person's booking links: all of them under Lessons, and one slim
 * line on Home (`compact`). While loading or if it fails, nothing shows.
 * `onNew` hands making a link to the New lesson window.
 */
export function BookingLinks({ compact = false, onNew }: { compact?: boolean; onNew?: () => void }) {
  const router = useRouter()
  const accountId = useActiveAccountId()
  const session = useDashboardSession().data
  const userId = session?.user?.id
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: bookingPageKeys.list(accountId), queryFn: fetchBookingPages, retry: false, staleTime: 60_000 })
  if (!query.data?.pages) return null
  // An admin's list holds the whole account's links. Home is about their own.
  const mine = compact ? query.data.pages.filter((page) => page.tutor_id === userId) : query.data.pages
  const refresh = () => queryClient.invalidateQueries({ queryKey: bookingPageKeys.all })

  async function toggle(page: BookingPage) {
    try {
      await setBookingPageActive(page.id, !page.active)
      await refresh()
      toast.success(page.active ? 'Link turned off.' : 'Link turned on.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "We couldn't change the booking link. Try again.")
    }
  }

  if (compact) {
    const firstActive = mine.find((page) => page.active)
    if (firstActive) return <CompactLink page={firstActive} />
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-dashboard-panel border border-[#dedbec] bg-[#f4f3fa] px-4 py-3">
        <CalendarPlus aria-hidden="true" className="size-4 shrink-0 text-dashboard-entity-lesson" />
        <p className="min-w-0 flex-1 text-sm text-dashboard-foreground">Let students book a lesson with you</p>
        <LinkButton href={NEW_LINK_HREF} variant="outline">New booking link</LinkButton>
      </div>
    )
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
          <Button fullWidthMobile icon={<Plus aria-hidden="true" className="size-4" />} onClick={onNew}>New booking link</Button>
        </Card>
      ) : (
        <div className="grid items-start gap-3 lg:grid-cols-2">
          {mine.map((page, at) => (
            <BookingLinkCard key={page.id} title={page.tutor_id !== userId && page.tutor_name ? `${page.title} · ${page.tutor_name}` : page.title} durationMinutes={page.duration_minutes} priceLabel={page.price} url={page.url}
              active={page.active} onToggle={() => void toggle(page)}
              readiness={at === 0 && page.tutor_id === userId ? { source: query.data.hours } : undefined} onSetHours={() => router.push(HOURS_HREF)} />
          ))}
        </div>
      )}
    </section>
  )
}
