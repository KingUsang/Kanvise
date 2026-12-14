import type { HelpArticle } from '../schema'

export const whoCanSeeWhatArticle: HelpArticle = {
  slug: 'who-can-see-what',
  title: 'Roles and who can see what',
  summary: 'A clear breakdown of what Independent Tutors, Agency Admins, Agency Tutors, and Students can see and do in Kanvise.',
  intro: 'Tutoring agencies run on clear boundaries. Admins need full visibility across schedules, students, and payments; tutors need a calm workspace focused strictly on their own students; and students should only ever see their own lessons and work.',
  audience: 'agency',
  collection: 'introduction',
  icon: 'shield',
  minutes: 3,
  owner: 'Security & Tenancy',
  lastVerified: '2026-12-14',
  synonyms: [
    'permissions',
    'roles',
    'privacy',
    'access',
    'admin vs tutor',
    'who sees notes',
    'who sees payments',
    'agency permissions',
    'can tutors see payments',
    'can students see notes',
    'recording privacy',
    'watch a lesson',
    'observer',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/tutors/tutors-list-view.tsx', label: 'Add tutor' },
    { file: 'web/src/components/dashboard/team/team-view.tsx', label: 'Add team member' },
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'Payments' },
  ],
  sections: [
    {
      id: 'role-matrix',
      heading: 'Permissions at a glance',
      text: 'Every rule below is enforced by the server as well as in the sidebar. If a role does not have access to an area, neither the page nor the underlying data is accessible to them.',
      matrix: {
        caption: 'Kanvise role visibility and permissions matrix',
        columns: ['Independent Tutor', 'Agency Admin', 'Agency Tutor', 'Student'],
        rows: [
          {
            capability: 'Courses, lessons & calendar',
            detail: 'Viewing and managing schedules across the account',
            values: [
              { state: 'yes', label: 'All yours' },
              { state: 'yes', label: 'Whole agency' },
              { state: 'own', label: 'Assigned only' },
              { state: 'own', label: 'Own only' },
            ],
          },
          {
            capability: 'Payments, bank account & prices',
            detail: 'Setting prices, viewing revenue, connecting Paystack',
            values: [
              { state: 'yes', label: 'Full access' },
              { state: 'yes', label: 'Full access' },
              { state: 'no', label: 'Hidden (Paid label only)' },
              { state: 'no', label: 'Receipts only' },
            ],
          },
          {
            capability: 'Booking links & weekly hours',
            detail: 'Creating free or paid links and editing availability',
            values: [
              { state: 'yes', label: 'Free & paid' },
              { state: 'yes', label: 'For any tutor' },
              { state: 'own', label: 'Links made for them & own hours' },
              { state: 'no', label: 'Books only' },
            ],
          },
          {
            capability: 'Students list & imports',
            detail: 'Adding, importing, editing, or removing students',
            values: [
              { state: 'yes', label: 'Full access' },
              { state: 'yes', label: 'Full access' },
              { state: 'own', label: 'Assigned students (read)' },
              { state: 'no', label: 'No' },
            ],
          },
          {
            capability: 'Private tutor notes',
            detail: 'In-lesson Notes and student profile notes',
            values: [
              { state: 'yes', label: 'You only' },
              { state: 'yes', label: 'Staff only' },
              { state: 'own', label: 'Assigned students' },
              { state: 'no', label: 'Never visible' },
            ],
          },
          {
            capability: 'Lesson summaries',
            detail: 'Drafting and completing post-lesson feedback',
            values: [
              { state: 'yes', label: 'Draft & complete' },
              { state: 'yes', label: 'All summaries' },
              { state: 'own', label: 'Own lessons' },
              { state: 'own', label: 'Only after Complete' },
            ],
          },
          {
            capability: 'Classroom recordings',
            detail: 'Requires consent from every student in the lesson',
            values: [
              { state: 'yes', label: 'Watch & delete' },
              { state: 'yes', label: 'Watch & delete' },
              { state: 'own', label: 'Own lessons (watch)' },
              { state: 'own', label: 'Own lessons (if allowed)' },
            ],
          },
        ],
      },
    },
    {
      id: 'privacy-guarantees',
      heading: 'Four privacy rules that never bend',
      text: 'No matter how you configure your workspace, Kanvise keeps these boundaries in place:',
      steps: [
        {
          text: '**Students never see private notes or draft summaries.**',
          detail: 'In-lesson Notes and student profile notes are strictly staff-only. A lesson summary only becomes visible to a student when the tutor clicks Complete.',
        },
        {
          text: '**Agency Tutors never see bank accounts or payment amounts.**',
          detail: 'The Payments page never appears in a tutor’s sidebar. On paid lessons they teach, they only see a simple read-only Paid label.',
        },
        {
          text: '**Admin classroom visits are always transparent.**',
          detail: 'If an Agency Admin joins a live classroom to watch, both the tutor and student see a clear banner naming the admin who is watching.',
        },
        {
          text: '**Recordings only happen with explicit consent.**',
          detail: 'Even when account-wide recording is on, a lesson will not record if any student in the room does not have recording consent recorded. Learn more in [Add students & recording consent](/help/add-students#recording-consent).',
        },
      ],
    },
    {
      id: 'one-person-two-roles',
      heading: 'If one person is both an Admin and a Tutor',
      text: 'In a tutoring agency, an Admin who also teaches does not need a second email address. Add yourself on the [Tutors](/dashboard/tutors){external} page and use **Switch role** in your profile menu whenever you want a quieter screen focused solely on your own classes.',
      media: {
        kind: 'image',
        src: '/help/screenshots/v2/tour-tutors.png',
        alt: 'Full Kanvise Tutors page showing Chidi Okafor with both You and Admin badges alongside Priya Shah and Michael Chen.',
        width: 1280,
        height: 800,
        caption: 'Admins who also teach appear in Tutors with an Admin badge and can switch between Admin and Tutor views any time.',
      },
      links: [
        { label: 'How to add tutors & switch roles', href: '/help/invite-your-team' },
      ],
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can an agency Tutor connect their own Calendly?',
          a: 'No. Anyone who books on a connected Calendly becomes a student, and only Admins add students. An Independent Tutor or a teaching Admin connects their own under Settings → Availability.',
        },
        {
          q: 'Can an agency Tutor create a paid booking link?',
          a: 'No. Agency Tutors do not create booking links, because whoever books becomes a student. Agency Admins create free or paid links (paid ones need a verified payout bank account) for any tutor in the agency.',
        },
      ],
    },
  ],
  related: ['invite-your-team', 'starter-guide-agency', 'understanding-kanvise', 'add-students'],
}
