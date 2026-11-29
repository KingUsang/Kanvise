import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { RecordingsSkeleton } from '@/components/dashboard/recordings/recordings-view'
import { RecordingsClient } from '@/components/dashboard/recordings/recordings-client'

export default async function RecordingsPage() {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  return (
    <div className="mx-auto w-full max-w-[1440px] animate-in fade-in duration-500">
      <Suspense fallback={<RecordingsSkeleton />}>
        <RecordingsClient />
      </Suspense>
    </div>
  )
}
