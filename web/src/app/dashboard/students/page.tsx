import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { PageLoadingState } from '@/components/dashboard/async-states'
import { StudentsClient } from '@/components/dashboard/students/students-client'

export default async function StudentsPage() {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  return (
    <div className="mx-auto w-full max-w-[1440px] animate-in fade-in duration-500">
      <Suspense fallback={<PageLoadingState label="Loading students" />}>
        <StudentsClient />
      </Suspense>
    </div>
  )
}
