import type { Metadata } from 'next'
import { HelpIndex } from '@/components/help/help-index'

export const metadata: Metadata = {
  title: 'Help Centre | Kanvise',
  description: 'Step-by-step visual guides for running your tutoring on Kanvise — from setup and inviting tutors to scheduling lessons and getting paid.',
}

export default function HelpPage() {
  return <HelpIndex />
}
