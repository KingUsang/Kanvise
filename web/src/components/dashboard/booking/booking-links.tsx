'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { CalendarPlus, Plus } from 'lucide-react'
import { BookingLinkCard } from '@/components/booking/booking-link-card'
import { Button, LinkButton } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useActiveAccountId } from '@/lib/account-preference'
import { bookingPageKeys, fetchBookingPages, setBookingPageActive, type BookingPage } from '@/lib/booking-pages-api'
import { useDashboardSession } from '@/lib/dashboard-session'
import { toast } from '@/lib/toast'

const HOURS_HREF = '/dashboard/settings?section=availability'

/** Where Home sends someone who has no link yet. */
const NEW_LINK_HREF = '/dashboard/lessons?view=links&new=1&who=student'

/** Where Home sends someone to see the links they have. */
const LINKS_HREF = '/dashboard/lessons?view=links'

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
  // Only those who may add students make a link (admins today). Others still see and turn off the ones made for them.
  const canCreate = query.data.can_create !== false
  if (!canCreate && mine.length === 0) return null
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
    // Home: always the way to make a link, with a way on to the ones already made.
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-dashboard-panel border border-[#dedbec] bg-[#f4f3fa] px-4 py-3">
        <CalendarPlus aria-hidden="true" className="size-4 shrink-0 text-dashboard-entity-lesson" />
        <p className="min-w-0 flex-1 text-sm text-dashboard-foreground">Let students book a lesson with you</p>
        {mine.length > 0 ? <LinkButton href={LINKS_HREF} variant="quiet">See booking links</LinkButton> : null}
        {canCreate ? <LinkButton href={NEW_LINK_HREF} variant="outline">New booking link</LinkButton> : null}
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
        <>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-dashboard-section-title font-medium text-dashboard-foreground">Booking links</h2>
          {canCreate ? <Button variant="outline" icon={<Plus aria-hidden="true" className="size-4" />} onClick={onNew}>New booking link</Button> : null}
        </div>
        <div className="grid items-start gap-3 lg:grid-cols-2">
          {mine.map((page, at) => (
            <BookingLinkCard key={page.id} title={page.tutor_id !== userId && page.tutor_name ? `${page.title} · ${page.tutor_name}` : page.title} durationMinutes={page.duration_minutes} priceLabel={page.price} url={page.url}
              active={page.active} onToggle={() => void toggle(page)}
              readiness={at === 0 && page.tutor_id === userId ? { source: query.data.hours } : undefined} onSetHours={() => router.push(HOURS_HREF)} />
          ))}
        </div>
        </>
      )}
    </section>
  )
}
