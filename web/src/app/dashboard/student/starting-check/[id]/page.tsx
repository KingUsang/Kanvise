import { StartingCheckClient } from '@/components/starting-check/starting-check-client'

export default async function AuthenticatedStartingCheckPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <StartingCheckClient checkId={id} />
}
