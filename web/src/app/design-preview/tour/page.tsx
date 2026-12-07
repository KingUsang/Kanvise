import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { TourPreview, type TourPreviewScreen } from './tour-preview'

export const metadata: Metadata = { title: 'Tour preview | Kanvise', robots: { index: false, follow: false } }

const SCREENS: TourPreviewScreen[] = ['welcome', 'journey', 'progress', 'walk', 'finish']

/**
 * Dev-only preview of the onboarding tour (23) with sample data. A 404 unless
 * NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1.
 * Query: screen=welcome|journey|progress|walk|finish, kind=independent|agency_owner|invited_tutor|invited_admin
 */
export default async function TourPreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW !== '1') notFound()
  const params = await searchParams
  const screen = SCREENS.find((item) => item === params.screen) ?? 'welcome'
  const kind = params.kind === 'agency_owner' || params.kind === 'invited_tutor' || params.kind === 'invited_admin' ? params.kind : 'independent'
  return <TourPreview screen={screen} kind={kind} />
}
