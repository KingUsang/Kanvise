import { StartingCheckClient } from '@/components/starting-check/starting-check-client'

export default async function StartingCheckPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return <StartingCheckClient token={token} />
}
