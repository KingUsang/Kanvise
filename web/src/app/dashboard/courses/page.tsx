import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { CoursesListSkeleton } from '@/components/dashboard/courses/courses-list-view'
import { CoursesClient } from '@/components/dashboard/courses/courses-client'

export default async function CoursesPage() {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  return (
    <div className="mx-auto w-full max-w-[1440px] animate-in fade-in duration-500">
      <Suspense fallback={<CoursesListSkeleton />}>
        <CoursesClient />
      </Suspense>
    </div>
  )
}
