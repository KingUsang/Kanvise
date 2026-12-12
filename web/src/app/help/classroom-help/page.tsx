import type { Metadata } from 'next'
import { ClassroomTroubleshooter } from '@/components/help/classroom-troubleshooter'

export const metadata: Metadata = {
  title: 'Classroom help | Kanvise Help',
  description: '60-second fixes for microphone, camera, Safari/iPhone, and classroom join links on Kanvise.',
}

export default function ClassroomHelpPage() {
  return <ClassroomTroubleshooter />
}
