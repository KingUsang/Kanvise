import type { Metadata } from 'next'
import { ClassroomTroubleshooter } from '@/components/help/classroom-troubleshooter'

export const metadata: Metadata = {
  title: 'Classroom help: fix camera, microphone or connection problems | Kanvise Help',
  description: 'Fast step-by-step fixes for no sound, blocked camera or microphone, join links, echo, and Safari on iPhone or iPad.',
  alternates: { canonical: '/help/classroom-help' },
}

export default function ClassroomHelpPage() {
  return <ClassroomTroubleshooter />
}
