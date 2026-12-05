import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { WorkPreview } from './work-preview'

export const metadata: Metadata = {
  title: 'Homework and quizzes preview | Kanvise',
  robots: { index: false, follow: false },
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Dev-only preview of the Homework and Quizzes screens with sample data, for
 * screenshots without a login. A 404 unless NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1.
 *
 * Query: view=homework-list|homework-list-all|homework|set-homework|set-homework-course|homework-solo|homework-solo-waiting|quizzes|quizzes-drafts|quiz-sent|quiz-draft.
 */
export default async function WorkPreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW !== '1') notFound()
  const params = await searchParams
  return <WorkPreview view={one(params.view) ?? 'homework-list'} />
}
