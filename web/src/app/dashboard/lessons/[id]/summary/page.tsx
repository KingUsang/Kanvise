import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { SummaryEditorSkeleton } from '@/components/dashboard/lessons/summary/summary-editor-view'
import { SummaryEditorClient } from '@/components/dashboard/lessons/summary/summary-editor-client'

export default async function LessonSummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  const { id } = await params
  return (
    <div className="mx-auto w-full max-w-[960px] animate-in fade-in duration-500">
      <Suspense fallback={<SummaryEditorSkeleton />}>
        <SummaryEditorClient lessonId={id} />
      </Suspense>
    </div>
  )
}
