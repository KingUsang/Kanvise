import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { RecordingsPreview } from './recordings-preview'

export const metadata: Metadata = {
  title: 'Recordings preview | Kanvise',
  robots: { index: false, follow: false },
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Dev-only preview of Recordings (17) with sample data, one URL per state, for screenshots without a login.
 * A 404 unless NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1.
 *
 * Query: role=admin|independent|tutor, state=<state id> (listed on RecordingsPreview).
 */
export default async function RecordingsPreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW !== '1') notFound()
  const params = await searchParams
  const role = one(params.role) === 'tutor' ? 'tutor' : one(params.role) === 'independent' ? 'independent' : 'admin'
  return <RecordingsPreview role={role} state={one(params.state) ?? 'rec'} />
}
