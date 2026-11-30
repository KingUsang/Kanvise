import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { HomeworkPageClient } from '@/components/dashboard/homework/homework-page-client'

export default async function HomeworkDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  const { id } = await params
  return (
    <div className="mx-auto w-full max-w-[1440px] animate-in fade-in duration-500">
      <Suspense fallback={null}>
        <HomeworkPageClient homeworkId={id} />
      </Suspense>
    </div>
  )
}
