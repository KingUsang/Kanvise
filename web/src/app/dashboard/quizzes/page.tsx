import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { QuizzesListClient } from '@/components/dashboard/quizzes/quizzes-list-client'

export const metadata = { title: 'Quizzes | Kanvise' }

export default async function QuizzesPage() {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  return (
    <div className="mx-auto w-full max-w-[1440px] animate-in fade-in duration-500">
      <Suspense fallback={null}>
        <QuizzesListClient />
      </Suspense>
    </div>
  )
}
