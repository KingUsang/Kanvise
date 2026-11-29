import { redirect } from 'next/navigation'

// Settings became Me (09 SA-10). Old links and bookmarks land there.
export default function StudentSettingsPage() {
  redirect('/dashboard/student/me')
}
