import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { LiveLessonsSkeleton } from '@/components/dashboard/lessons/live-lessons-view'
import { LiveLessonsClient } from '@/components/dashboard/lessons/live-lessons-client'

export default async function LiveLessonsPage() {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  return (
    <div className="mx-auto w-full max-w-[1440px] animate-in fade-in duration-500">
      <Suspense fallback={<LiveLessonsSkeleton />}>
        <LiveLessonsClient />
      </Suspense>
    </div>
  )
}
