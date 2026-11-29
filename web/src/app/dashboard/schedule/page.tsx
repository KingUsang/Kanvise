import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { CalendarSkeleton } from '@/components/dashboard/calendar/calendar-view'
import { CalendarClient } from '@/components/dashboard/calendar/calendar-client'

export default async function CalendarPage() {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  return (
    <div className="mx-auto w-full max-w-[1440px] animate-in fade-in duration-500">
      <Suspense fallback={<CalendarSkeleton />}>
        <CalendarClient />
      </Suspense>
    </div>
  )
}
