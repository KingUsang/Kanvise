import { Suspense } from 'react'
import { StudentQuizClient } from '@/components/student/student-quiz-client'
import { PageLoadingState } from '@/components/dashboard/async-states'

export default async function StudentQuizPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <Suspense fallback={<PageLoadingState label="Loading quiz" />}>
      <StudentQuizClient quizId={id} />
    </Suspense>
  )
}
