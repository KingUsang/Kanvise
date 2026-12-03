import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { TutorPageClient } from '@/components/dashboard/tutors/tutor-page-client'

export default async function TutorPage({ params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  const { id } = await params

  return (
    <div className="mx-auto w-full max-w-[1440px] animate-in fade-in duration-500">
      <TutorPageClient id={id} />
    </div>
  )
}
