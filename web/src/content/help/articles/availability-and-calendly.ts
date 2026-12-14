import type { HelpArticle } from '../schema'

export const availabilityAndCalendlyArticle: HelpArticle = {
  slug: 'availability-and-calendly',
  title: 'Set your weekly hours and connect Calendly (two-way sync)',
  summary: 'Control the days and times students can book you, set booking notice rules, and keep Calendly and Kanvise in two-way sync.',
  intro: 'Your weekly hours under **Settings → Availability** control every Kanvise booking link automatically — and your existing Kanvise lessons are subtracted so nobody can ever double-book you. If you also use Calendly, connect it in one click for full two-way sync.',
  audience: 'teaching',
  collection: 'lessons',
  icon: 'calendar',
  minutes: 3,
  owner: 'Payments & Scheduling',
  lastVerified: '2026-12-14',
  synonyms: [
    'availability',
    'weekly hours',
    'working hours',
    'calendly',
    'calendly sync',
    'two way sync',
    'busy times',
    'notice window',
    'buffer time',
    'google calendar',
    'cancel notice',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/settings/availability-section.tsx', label: 'Hours saved.' },
    { file: 'web/src/components/dashboard/settings/calendly-card.tsx', label: 'Connect Calendly' },
    { file: 'web/src/components/dashboard/settings/calendly-card.tsx', label: 'Disconnect Calendly' },
  ],
  sections: [
    {
      id: 'set-weekly-hours',
      heading: 'Edit your weekly hours and booking rules',
      text: 'Open [Settings → Availability](/dashboard/settings?section=availability){external}. By default, Kanvise starts you on Monday to Saturday, 9:00 AM to 6:00 PM in your time zone until you save your own hours.',
      media: {
        kind: 'image',
        src: '/help/screenshots/v2/availability-calendly.png',
        alt: 'Full Kanvise Availability screen showing the Connect Calendly button highlighted at top, day toggles for Monday through Sunday with 09:00 AM to 06:00 PM windows, Lagos time zone, 12 hours ahead notice dropdown, and More options.',
        width: 1280,
        height: 800,
        highlights: [
          { x: 62.2, y: 19.1, width: 12.4, height: 5.5, label: 'Optional Calendly sync', labelPosition: 'bottom' },
        ],
        caption: 'Set your weekly hours once — every free and paid booking link follows them automatically.',
      },
      steps: [
        {
          text: 'Toggle each weekday on or off and set your teaching start and end times.',
          detail: 'Click the **+** icon on any day to add split blocks (for example, 9:00 AM–12:00 PM and 4:00 PM–7:00 PM), or use the copy icon to apply one day’s hours across other days.',
        },
        {
          text: 'Confirm your **time zone** and minimum booking notice (such as **12 hours ahead**).',
        },
        {
          text: 'Expand **More options** if you want buffer time between lessons, how many days ahead students can book, or a cancellation notice window — then save.',
          detail: 'In a tutoring agency, Admins can view and edit weekly hours for any tutor in the agency as well as their own.',
        },
      ],
    },
    {
      id: 'connect-calendly',
      heading: 'Connect Calendly for two-way sync (optional)',
      text: 'Connecting Calendly is one step — there is no event type to choose, and students stay on your Kanvise booking link (they are never redirected out to Calendly).',
      steps: [
        {
          text: 'Open [Settings → Availability](/dashboard/settings?section=availability){external} and click **Connect Calendly**.',
        },
        {
          text: 'Approve the permissions in Calendly and you will return to Kanvise automatically.',
        },
        {
          text: 'To stop syncing later, return to the same card and click **Disconnect Calendly**.',
        },
      ],
      comparison: {
        caption: 'What syncs automatically once Calendly is connected',
        columns: ['Direction', 'What stays in sync'],
        rows: [
          ['**Hours, both ways**', 'Your default Calendly schedule copies into Kanvise, and saving days, times, or time zone in Kanvise updates your default Calendly schedule too. Date-specific changes you made by hand in Calendly stay intact.'],
          ['**Busy times**', 'Any busy event in Calendly is removed from your Kanvise booking slots so students cannot double-book you.'],
          ['**Kanvise → Calendly**', 'Upcoming Kanvise lessons (next 60 days) appear in Calendly, and moved or cancelled lessons update there too — without Calendly emailing the student.'],
          ['**Calendly → Kanvise**', 'Bookings made on your own Calendly page become lessons in Kanvise, and rescheduling or cancelling them in Calendly moves or cancels the Kanvise lesson.'],
        ],
      },
      callout: {
        tone: 'info',
        title: 'Using Calendly on a free plan?',
        body: 'Calendly’s free plan allows up to 5 new Kanvise-to-Calendly bookings pushed per day; any extra lessons wait in a queue and sync automatically as quota resets. Checking your free slots works smoothly even when many visitors open your booking link at once.',
      },
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Does Kanvise sync directly with Google Calendar yet?',
          a: 'Not directly yet. Every Kanvise lesson and booking email includes a standard calendar invite file you can add to Google Calendar in one tap, and Calendly two-way sync is live today.',
        },
        {
          q: 'In an agency, can every tutor connect Calendly?',
          a: 'No. Anyone who books on a connected Calendly becomes a student, so only Admins connect one. Each connection is your own and does not affect other tutors.',
        },
      ],
    },
  ],
  related: ['booking-links', 'schedule-a-lesson', 'who-can-see-what'],
}
