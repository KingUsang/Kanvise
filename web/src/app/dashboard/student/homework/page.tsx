import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { StudentShell } from '@/components/student/student-shell'
import { StudentHomeworkListClient } from '@/components/student/student-homework-list-client'
import { PageLoadingState } from '@/components/dashboard/async-states'

export default async function StudentHomeworkPage() {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  return (
    <StudentShell>
      <Suspense fallback={<PageLoadingState label="Loading homework" />}>
        <StudentHomeworkListClient />
      </Suspense>
    </StudentShell>
  )
}
