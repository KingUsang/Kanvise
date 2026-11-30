import { redirect } from 'next/navigation'

/**
 * Old Quizzes URL (dashboard/mocks, I12). Redirects to the new Quizzes page (spec 11, step 7).
 * The old mock exam pages at /dashboard/mocks/:id are retired; the new quizzes use different IDs.
 */
export default function MocksRedirectPage() {
  redirect('/dashboard/quizzes')
}
