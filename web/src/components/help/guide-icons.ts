import {
  Banknote,
  BookOpen,
  CalendarPlus,
  ClipboardPen,
  LogIn,
  ShieldCheck,
  UserPlus,
  Users,
  Video,
  Wrench,
} from 'lucide-react'
import type { HelpAudience, HelpIconName } from '@/content/help'

export const guideIcons: Record<HelpIconName, typeof BookOpen> = {
  calendar: CalendarPlus,
  camera: Video,
  money: Banknote,
  summary: ClipboardPen,
  course: BookOpen,
  students: UserPlus,
  team: Users,
  join: LogIn,
  shield: ShieldCheck,
  wrench: Wrench,
}

/** Semantic audience tints aligned with Kanvise entity tokens. */
export const guideTints: Record<HelpAudience, string> = {
  teaching: 'bg-dashboard-entity-lesson-tint text-dashboard-primary',
  agency: 'bg-dashboard-entity-course-tint text-dashboard-entity-course',
  student: 'bg-dashboard-entity-student-tint text-dashboard-entity-student',
}
