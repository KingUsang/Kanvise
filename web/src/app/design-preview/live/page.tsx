import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { LivePreview } from './live-preview'

export const metadata: Metadata = {
  title: 'Live lessons preview | Kanvise',
  robots: { index: false, follow: false },
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Dev-only preview of Live lessons (03 DB-09) with sample data, for screenshots without a login.
 * A 404 unless NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1. Query: state=live|live-empty|live-loading|live-error|live-offline|live-stale.
 */
export default async function LivePreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW !== '1') notFound()
  const params = await searchParams
  return <LivePreview state={one(params.state) ?? 'live'} />
}
