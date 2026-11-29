import { redirect } from 'next/navigation'

/** The old Timetable page is retired (I30). Its recurring lessons are in the Calendar's Week view. */
export default function TimetablePage() {
  redirect('/dashboard/schedule?view=week')
}
