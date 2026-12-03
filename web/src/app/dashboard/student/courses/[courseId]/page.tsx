import { Suspense } from 'react'
import { StudentCourseClient } from '@/components/student/student-courses-client'

export default async function StudentCoursePage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params
  return <Suspense fallback={null}><StudentCourseClient courseId={courseId} /></Suspense>
}
