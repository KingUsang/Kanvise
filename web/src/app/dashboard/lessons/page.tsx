import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { LessonsListSkeleton } from '@/components/dashboard/lessons/lessons-list-view'
import { LessonsClient } from '@/components/dashboard/lessons/lessons-client'

export default async function LessonsPage() {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  return (
    <div className="mx-auto w-full max-w-[1440px] animate-in fade-in duration-500">
      <Suspense fallback={<LessonsListSkeleton />}>
        <LessonsClient />
      </Suspense>
    </div>
  )
}
