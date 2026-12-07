import { Suspense } from 'react'
import { StudentHomeworkListClient } from '@/components/student/student-homework-list-client'
import { PageLoadingState } from '@/components/dashboard/async-states'

export default function StudentHomeworkPage() {
  return (
    <Suspense fallback={<PageLoadingState label="Loading homework" />}>
      <StudentHomeworkListClient />
    </Suspense>
  )
}
