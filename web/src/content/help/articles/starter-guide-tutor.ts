import type { HelpArticle } from '../schema'

export const starterGuideTutorArticle: HelpArticle = {
  slug: 'starter-guide-tutor',
  title: 'Independent Tutor step-by-step starter guide',
  summary: 'A simple checklist to take a new Independent Tutor account from sign-up to your first live lesson.',
  intro: 'You do not need to configure every screen in Kanvise before teaching your first lesson. Follow these steps in order and you will be ready in under fifteen minutes.',
  audience: 'teaching',
  collection: 'introduction',
  icon: 'compass',
  minutes: 3,
  owner: 'Product & Onboarding',
  lastVerified: '2026-12-12',
  synonyms: [
    'independent tutor',
    'solo tutor',
    'getting started',
    'starter guide',
    'new account',
    'first lesson',
    'onboarding',
    'setup checklist',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/students/students-list-view.tsx', label: 'Students' },
    { file: 'web/src/components/dashboard/lessons/lessons-list-view.tsx', label: 'Lessons' },
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'Add bank account' },
  ],
  sections: [
    {
      id: 'step-1-learn-layout',
      heading: '1. Get familiar with your workspace',
      text: 'Spend two minutes seeing where your schedule, students, courses, and settings live so nothing feels unfamiliar when a lesson is about to start.',
      media: {
        kind: 'image',
        src: '/help/screenshots/v2/tour-home.png',
        alt: 'Full Kanvise Dashboard showing Today’s schedule, left sidebar navigation, and Schedule lesson button.',
        width: 1280,
        height: 800,
        caption: 'Everything starts from your Dashboard and left sidebar.',
      },
      links: [
        { label: 'Understanding the sections of Kanvise', href: '/help/understanding-kanvise' },
      ],
    },
    {
      id: 'step-2-add-students',
      heading: '2. Add your first student (or import your list)',
      text: 'You can add one student in seconds, import a CSV or spreadsheet of up to 500 students, or even skip this step and create a student directly inside the **New lesson** window.',
      callout: {
        tone: 'tip',
        title: 'No email address? No problem',
        body: 'Students do not need an account or email to join your lessons — you can add them by name only and send their personal join link on WhatsApp.',
      },
      links: [
        { label: 'How to add or import students', href: '/help/add-students' },
        { label: 'Open Students in Kanvise', href: '/dashboard/students', external: true, variant: 'outline' },
      ],
    },
    {
      id: 'step-3-schedule-or-booking',
      heading: '3. Schedule your first lesson or share a booking link',
      text: 'Click **Schedule lesson** from your [Dashboard](/dashboard){external} or [Lessons](/dashboard/lessons){external}. Choose **I do** when you already agreed a time with your student, or switch **Who picks the time?** to **The student** to create a free or paid booking link.',
      links: [
        { label: 'Open Lessons in Kanvise', href: '/dashboard/lessons', external: true, variant: 'outline' },
        { label: 'Set your weekly hours & Calendly', href: '/dashboard/settings?section=availability', external: true, variant: 'outline' },
      ],
    },
    {
      id: 'step-4-test-classroom',
      heading: '4. Check your camera and microphone privately',
      text: 'Before your first student joins, open the private [Test classroom](/class/test){external} to verify your microphone, speakers, whiteboard, and screen sharing with zero pressure. Remember: your camera always starts turned off until you switch it on inside the room.',
      links: [
        { label: 'Open Test classroom', href: '/class/test', external: true },
        { label: 'Bookmark Classroom help (60s fixes)', href: '/help/classroom-help', variant: 'outline' },
      ],
    },
    {
      id: 'step-5-connect-payouts',
      heading: '5. Connect your bank account to get paid (optional)',
      text: 'Whenever you are ready to charge for lessons, paid booking links, or courses, open [Payments](/dashboard/payments){external} and click **Add bank account**. Kanvise verifies your Nigerian bank account automatically through Paystack with no platform fee from Kanvise.',
      links: [
        { label: 'Open Payments in Kanvise', href: '/dashboard/payments', external: true, variant: 'outline' },
      ],
    },
  ],
  related: ['understanding-kanvise', 'add-students', 'who-can-see-what'],
}
