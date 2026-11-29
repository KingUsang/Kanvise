import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { CoursePageSkeleton } from '@/components/dashboard/courses/course-page-view'
import { CoursePageClient } from '@/components/dashboard/courses/course-page-client'

export default async function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  const { id } = await params
  return (
    <div className="mx-auto w-full max-w-[1440px] animate-in fade-in duration-500">
      <Suspense fallback={<CoursePageSkeleton />}>
        <CoursePageClient courseId={id} />
      </Suspense>
    </div>
  )
}
