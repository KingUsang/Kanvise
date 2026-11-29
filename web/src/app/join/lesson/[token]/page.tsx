import type { Metadata } from 'next'
import LessonJoin from './LessonJoin'

export const metadata: Metadata = {
  title: 'Your lesson | Kanvise',
  // A personal link is a credential: keep it out of search results and never send it on as a referrer.
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

/** The page a student's personal lesson link opens (09 SA-02). No sign-in. The token is the credential. */
export default async function LessonJoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return <LessonJoin token={TOKEN_PATTERN.test(token) ? token : null} />
}
