import { Suspense } from 'react'
import { StudentLessonsClient } from '@/components/student/student-lessons-client'

export default function StudentLessonsPage() {
  return <Suspense fallback={null}><StudentLessonsClient /></Suspense>
}
