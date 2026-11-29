import { StudentLessonClient } from '@/components/student/student-lessons-client'

export default async function StudentLessonPage({ params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params
  return <StudentLessonClient lessonId={lessonId} />
}
