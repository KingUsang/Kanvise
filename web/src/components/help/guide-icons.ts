import type { LucideIcon } from 'lucide-react'
import {
  BookOpen,
  CalendarPlus,
  Compass,
  FileText,
  LogIn,
  ShieldCheck,
  UserPlus,
  Users,
  Video,
  Wallet,
  Wrench,
} from 'lucide-react'
import type { HelpAudience, HelpIconName } from '@/content/help'

export const guideIcons: Record<HelpIconName, LucideIcon> = {
  compass: Compass,
  calendar: CalendarPlus,
  camera: Video,
  money: Wallet,
  summary: FileText,
  course: BookOpen,
  students: UserPlus,
  team: Users,
  join: LogIn,
  shield: ShieldCheck,
  wrench: Wrench,
}

export const guideTints: Record<HelpAudience, string> = {
  teaching: 'bg-dashboard-entity-lesson-tint text-dashboard-entity-lesson',
  agency: 'bg-dashboard-entity-tutor-tint text-dashboard-entity-tutor',
  student: 'bg-dashboard-entity-student-tint text-dashboard-entity-student',
}
