import { redirect } from 'next/navigation'

/** The old lesson detail address (I18). Lessons open on the Lessons pages. */
export default async function OldLessonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  redirect(`/dashboard/lessons/${encodeURIComponent(id)}`)
}
