import { Suspense } from 'react'
import { StudentMe } from '@/components/student/student-me'

export default function StudentMePage() {
  return <Suspense fallback={null}><StudentMe /></Suspense>
}
