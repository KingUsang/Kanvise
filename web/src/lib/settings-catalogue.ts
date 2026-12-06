/*
 * What Settings (12) shows. Groups and section names are D-17 to D-19:
 * PERSONAL, LESSONS, ACCOUNT. Notification preferences are personal controls;
 * Kavi appears under LESSONS when Kavi is configured, and Billing remains
 * hidden until its contract exists.
 */
export type SettingsGroupId = 'personal' | 'lessons' | 'account'
export type SettingsSectionId =
  | 'profile'
  | 'security'
  | 'notifications'
  | 'teach'
  | 'lessons'
  | 'availability'
  | 'kavi'
  | 'general'
  | 'data'

export type SettingsSection = {
  id: SettingsSectionId
  group: SettingsGroupId
  label: string
  /** Agency tutors see only the PERSONAL group. */
  personal: boolean
}

export const SETTINGS_GROUP_LABELS: Record<SettingsGroupId, string> = {
  personal: 'PERSONAL',
  lessons: 'LESSONS',
  account: 'ACCOUNT',
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  { id: 'profile', group: 'personal', label: 'My profile', personal: true },
  { id: 'security', group: 'personal', label: 'Sign-in and security', personal: true },
  { id: 'notifications', group: 'personal', label: 'Notifications', personal: true },
  { id: 'teach', group: 'lessons', label: 'How you teach', personal: false },
  { id: 'lessons', group: 'lessons', label: 'Lessons and classroom', personal: false },
  { id: 'availability', group: 'lessons', label: 'Availability', personal: true },
  { id: 'kavi', group: 'lessons', label: 'Kavi', personal: false },
  { id: 'general', group: 'account', label: 'General', personal: false },
  { id: 'data', group: 'account', label: 'Data and privacy', personal: false },
]

export function visibleSettingsSections(isAdmin: boolean, showKavi = true) {
  return SETTINGS_SECTIONS.filter(
    (section) => (isAdmin || section.personal) && (showKavi || section.id !== 'kavi'),
  )
}

export function groupedSettingsSections(isAdmin: boolean, showKavi = true) {
  const sections = visibleSettingsSections(isAdmin, showKavi)
  return (Object.keys(SETTINGS_GROUP_LABELS) as SettingsGroupId[])
    .map((id) => ({ id, label: SETTINGS_GROUP_LABELS[id], sections: sections.filter((section) => section.group === id) }))
    .filter((group) => group.sections.length > 0)
}

export function isSettingsSectionId(value: string | null | undefined): value is SettingsSectionId {
  return SETTINGS_SECTIONS.some((section) => section.id === value)
}

export type SettingsRow = {
  id: string
  title: string
  line: string
  section: SettingsSectionId
  card: string | null
}

/** Every row, with the line shown under its title. Search reads titles and lines. */
export const SETTINGS_ROWS: SettingsRow[] = [
  { id: 'photo', title: 'Photo', line: 'Shown to students in their app.', section: 'profile', card: null },
  { id: 'name', title: 'First name and last name', line: 'This is the name shown to others in Kanvise.', section: 'profile', card: null },
  { id: 'display-name', title: 'Display name for students', line: 'What your students see. Leave blank to use your name.', section: 'profile', card: null },
  { id: 'bio', title: 'Short bio', line: "Shown on the student's course page.", section: 'profile', card: null },
  { id: 'timezone', title: 'Timezone', line: 'Lesson times are shown in this timezone.', section: 'profile', card: null },
  { id: 'whatsapp', title: 'WhatsApp number', line: 'Used for the WhatsApp buttons you see. Never shown to students unless you share it.', section: 'profile', card: null },
  { id: 'email', title: 'Email', line: 'This is the email you sign in with.', section: 'security', card: null },
  { id: 'password', title: 'Password', line: 'Must be at least 8 characters.', section: 'security', card: null },
  { id: 'devices', title: 'Sign out everywhere else', line: 'Signs you out of Kanvise on every other phone and computer.', section: 'security', card: null },
  { id: 'notification-preferences', title: 'Notification preferences', line: 'Choose which lesson and teaching updates reach you.', section: 'notifications', card: null },
  { id: 'audience', title: 'Who you mostly teach', line: 'Sets the default lesson length and the reading level of what Kavi writes for students.', section: 'teach', card: null },
  { id: 'class-format', title: 'How you usually teach', line: 'Sets how the People step of the New course wizard starts.', section: 'teach', card: null },
  { id: 'subjects', title: 'Subjects', line: 'Suggested first in the New course wizard.', section: 'teach', card: null },
  { id: 'lesson-length', title: 'Default lesson length', line: 'Used when you schedule a new lesson.', section: 'lessons', card: 'Lessons' },
  { id: 'classroom-opens', title: 'Classroom opens for students', line: 'Tutors and admins can always go in early to set up. Starting soon begins at the same time.', section: 'lessons', card: 'Lessons' },
  { id: 'reminders', title: 'Remind students', line: 'Students always get a reminder 30 minutes before. You can add one 24 hours before.', section: 'lessons', card: 'Lessons' },
  { id: 'auto-end', title: 'End lessons automatically', line: 'After everyone leaves, wait this long before the lesson ends.', section: 'lessons', card: 'Lessons' },
  { id: 'record-lessons', title: 'Record lessons', line: 'Lessons are recorded only when every student has consent.', section: 'lessons', card: 'Recordings' },
  { id: 'watch-recordings', title: 'Students can watch recordings', line: 'Students can play back lessons they were in.', section: 'lessons', card: 'Recordings' },
  { id: 'keep-recordings', title: 'Keep recordings for', line: 'Recordings are deleted after this. Summaries are kept.', section: 'lessons', card: 'Recordings' },
  { id: 'weekly-hours', title: 'Weekly hours', line: 'The times people who pay for a lesson can pick from.', section: 'availability', card: null },
  { id: 'booking-rules', title: 'Booking rules', line: 'Minimum notice, gap between lessons, how far ahead, and how late a payer can cancel.', section: 'availability', card: null },
  { id: 'kavi-style', title: 'Writing style', line: 'One style shapes what Kavi drafts for you: lesson summaries, course plans and homework instructions.', section: 'kavi', card: 'Writing style' },
  { id: 'kavi-language', title: 'Language', line: 'English, written in British spelling.', section: 'kavi', card: 'Language and levels' },
  { id: 'kavi-levels', title: 'How you name levels', line: 'Kavi uses these names when it mentions a level.', section: 'kavi', card: 'Language and levels' },
  { id: 'kavi-summaries', title: 'Kavi drafts lesson summaries', line: 'From the recording, or from your lesson notes when you press Draft with Kavi.', section: 'kavi', card: 'What Kavi does' },
  { id: 'kavi-suggestions', title: 'Kavi suggestions on the dashboard', line: 'Suggested next steps on your dashboard based on recent lessons.', section: 'kavi', card: 'What Kavi does' },
  { id: 'kavi-homework-feedback', title: 'Kavi can read handed-in work when you ask for feedback', line: 'Only when you press Draft feedback with Kavi.', section: 'kavi', card: 'What Kavi does' },
  { id: 'account-name', title: 'Name', line: 'The agency name, or the name of your tutoring.', section: 'general', card: null },
  { id: 'logo', title: 'Logo', line: 'Optional. Shown in the student app.', section: 'general', card: null },
  { id: 'country', title: 'Country and currency', line: 'Used later for billing.', section: 'general', card: null },
  { id: 'account-timezone', title: 'Account timezone', line: 'Used for times in emails and as the starting timezone for new students.', section: 'general', card: null },
  { id: 'export-student', title: "Export a student's data", line: 'Download everything Kanvise holds about one student.', section: 'data', card: 'Export' },
  { id: 'delete-student', title: "Delete a student's data", line: 'A privacy request. It cannot be undone.', section: 'data', card: "Delete a student's data" },
]

export function sectionLabel(id: SettingsSectionId) {
  return SETTINGS_SECTIONS.find((section) => section.id === id)?.label ?? ''
}

/** "Lessons and classroom › Recordings" */
export function rowPlace(row: SettingsRow) {
  return row.card && row.card !== sectionLabel(row.section) ? `${sectionLabel(row.section)} › ${row.card}` : sectionLabel(row.section)
}

/** Find a setting: rows the person can see whose title, line or place has every typed word. */
export function findSettingRows(term: string, isAdmin: boolean, showKavi = true): SettingsRow[] {
  const words = term.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const visible = new Set(visibleSettingsSections(isAdmin, showKavi).map((section) => section.id))
  return SETTINGS_ROWS.filter((row) => visible.has(row.section)).filter((row) => {
    const haystack = `${row.title} ${row.line} ${rowPlace(row)}`.toLowerCase()
    return words.every((word) => haystack.includes(word))
  })
}
