import { Banknote, BookOpen, CalendarPlus, ClipboardPen, LogIn, UserPlus, Users, Video } from 'lucide-react'
import type { HelpGuide } from '@/content/help'

export const guideIcons: Record<HelpGuide['icon'], typeof BookOpen> = {
  calendar: CalendarPlus,
  camera: Video,
  money: Banknote,
  summary: ClipboardPen,
  course: BookOpen,
  students: UserPlus,
  team: Users,
  join: LogIn,
}

/** A tint per audience, so the three groups are easy to tell apart. */
export const guideTints: Record<HelpGuide['audience'], string> = {
  teaching: 'bg-[#efedfb] text-[#2e2877]',
  agency: 'bg-[#fdf0e3] text-[#9a4b0b]',
  student: 'bg-[#e6f5ee] text-[#17603f]',
}
