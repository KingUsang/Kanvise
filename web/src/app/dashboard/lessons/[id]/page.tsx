import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { LessonPageSkeleton } from '@/components/dashboard/lessons/lesson-page-view'
import { LessonPageClient } from '@/components/dashboard/lessons/lesson-page-client'

export default async function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  const { id } = await params
  return (
    <div className="mx-auto w-full max-w-[1440px] animate-in fade-in duration-500">
      <Suspense fallback={<LessonPageSkeleton />}>
        <LessonPageClient lessonId={id} />
      </Suspense>
    </div>
  )
}
