import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { StudentShell } from '@/components/student/student-shell'
import { StudentHomeworkDetailClient } from '@/components/student/student-homework-detail-client'
import { PageLoadingState } from '@/components/dashboard/async-states'

export default async function StudentHomeworkDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  const { id } = await params
  return (
    <StudentShell>
      <Suspense fallback={<PageLoadingState label="Loading homework" />}>
        <StudentHomeworkDetailClient homeworkId={id} />
      </Suspense>
    </StudentShell>
  )
}
