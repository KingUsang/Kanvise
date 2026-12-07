import type { Metadata } from 'next'
import { HelpIndex } from '@/components/help/help-index'

export const metadata: Metadata = {
  title: 'Help | Kanvise',
  description: 'Short guides for teaching, getting paid and joining lessons on Kanvise.',
  alternates: { canonical: '/help' },
}

export default function HelpPage() {
  return <HelpIndex />
}
