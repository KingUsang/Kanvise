import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { StudentPageClient } from '@/components/dashboard/students/student-page-client'

export default async function StudentPage({ params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: claimsData, error } = await supabase.auth.getClaims()
  if (error || !claimsData?.claims) redirect('/')
  const { id } = await params
  return (
    <div className="mx-auto w-full max-w-[1440px] animate-in fade-in duration-500">
      <StudentPageClient studentId={id} />
    </div>
  )
}
