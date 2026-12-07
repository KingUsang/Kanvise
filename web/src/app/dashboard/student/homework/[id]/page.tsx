import { Suspense } from 'react'
import { StudentHomeworkDetailClient } from '@/components/student/student-homework-detail-client'
import { PageLoadingState } from '@/components/dashboard/async-states'

export default async function StudentHomeworkDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <Suspense fallback={<PageLoadingState label="Loading homework" />}>
      <StudentHomeworkDetailClient homeworkId={id} />
    </Suspense>
  )
}
