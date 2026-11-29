import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { HomeworkListClient } from '@/components/dashboard/homework/homework-list-client'

export const metadata = { title: 'Homework | Kanvise' }

export default async function HomeworkPage() {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  return (
    <div className="mx-auto w-full max-w-[1440px] animate-in fade-in duration-500">
      <Suspense fallback={null}>
        <HomeworkListClient />
      </Suspense>
    </div>
  )
}
