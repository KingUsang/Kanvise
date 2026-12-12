/**
 * What's new (01-app-shell SH-04a). Writing an entry here is part of shipping
 * a feature. Newest first. Each item is a short bold name and one sentence on
 * what it does for the reader, in plain words.
 */
export type ChangelogSection = 'features' | 'fixes' | 'speed'

export type ChangelogItem = { name: string; text: string; helpSlug?: string }

export type ChangelogEntry = {
  /** Stable id; the newest id is what "read" means on this device. */
  id: string
  /** Calendar date, YYYY-MM-DD. */
  date: string
  sections: Partial<Record<ChangelogSection, ChangelogItem[]>>
}

export const changelogSectionLabels: Record<ChangelogSection, string> = {
  features: 'New features & improvements',
  fixes: 'Fixes',
  speed: 'Speed improvements',
}

export const changelog: ChangelogEntry[] = [
  {
    id: '2026-12-13-help-centre-v2',
    date: '2026-12-13',
    sections: {
      features: [
        { name: 'Visual Help Centre & Classroom help', text: 'Browse step-by-step guides with full-screen screenshots, short walkthrough clips, and a 60-second classroom troubleshooter under Help.', helpSlug: 'understanding-kanvise' },
        { name: 'Paid booking links', text: 'Let students choose a time from your free hours and pay in one flow — and agency admins can make booking links for any tutor.', helpSlug: 'booking-links' },
        { name: 'Calendly two-way sync', text: 'Connect Calendly once under Settings → Availability so your hours, busy times, and lessons stay in step both ways.', helpSlug: 'availability-and-calendly' },
      ],
    },
  },
  {
    id: '2026-12-07-getting-started',
    date: '2026-12-07',
    sections: {
      features: [
        { name: 'A guided start', text: 'New accounts get a short Getting started card that ticks itself as you schedule a lesson, test your classroom and add your bank account.' },
        { name: 'Help guides', text: 'Short, searchable guides are under Help.' },
      ],
      fixes: [{ name: 'Finishing sign-up', text: 'If you left before answering the first questions, signing in now takes you back to them.' }],
    },
  },
  {
    id: '2026-11-28-new-shell',
    date: '2026-11-28',
    sections: {
      features: [
        { name: 'A calmer sidebar', text: 'Your pages are now grouped into People, Work, Library and Account, and the page you are on is marked with an orange bar.' },
        { name: 'Bottom bar on phones', text: 'Today, Calendar and More sit at the bottom of the screen, and More opens everything else in one sheet.' },
        { name: 'Switch accounts from the sidebar', text: 'If you work with more than one tutoring agency, tap the account name at the top to move between them.' },
        { name: 'Share feedback', text: 'Send us a note from the ? menu whenever something works well, gets in your way, or is missing.' },
      ],
      fixes: [
        { name: 'Full-height sidebar', text: 'The sidebar now reaches the bottom of the window on long pages.' },
      ],
    },
  },
]
