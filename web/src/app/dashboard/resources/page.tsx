import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { LibrarySkeleton } from '@/components/dashboard/resources/library-view'
import { ResourcesClient } from '@/components/dashboard/resources/resources-client'

export default async function ResourcesPage() {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  return (
    <div className="mx-auto w-full max-w-[1440px] animate-in fade-in duration-500">
      <Suspense fallback={<LibrarySkeleton />}>
        <ResourcesClient />
      </Suspense>
    </div>
  )
}
