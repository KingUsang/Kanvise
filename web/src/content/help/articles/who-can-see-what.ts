import type { HelpArticle } from '../schema'

export const whoCanSeeWhatArticle: HelpArticle = {
  slug: 'who-can-see-what',
  title: 'Who can see what in Kanvise',
  summary: 'A clear breakdown of what Independent Tutors, agency Admins, agency Tutors, and Students can see and do.',
  whyThisMatters: 'Tutoring agencies run on trust. Admins need oversight across courses, booking links, and payments; tutors need a calm teaching space without seeing agency money or other tutors’ students; students should only ever see their own work.',
  audience: 'agency',
  collection: 'money-and-privacy',
  icon: 'shield',
  minutes: 3,
  owner: 'Security & Tenancy',
  lastVerified: '2026-12-09',
  featured: true,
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
      text: 'Every rule below is enforced on the server as well as in the sidebar. If a role does not have access to an area, neither the page nor the underlying data is accessible to them.',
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
              { state: 'own', label: 'Own free links & hours' },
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
      text: 'No matter how you configure your account, Kanvise always keeps these boundaries in place:',
      steps: [
        {
          text: '**Students never see private notes or draft summaries.**',
          detail: 'In-lesson Notes and student profile notes are staff-only. A lesson summary only becomes visible to a student when the tutor presses Complete.',
        },
        {
          text: '**Agency Tutors never see bank accounts or payment amounts.**',
          detail: 'The Payments page does not appear in a tutor’s sidebar. On paid lessons they teach, they only see a simple read-only Paid chip.',
        },
        {
          text: '**Admin classroom visits are always transparent.**',
          detail: 'If an agency Admin joins a live lesson to watch, both the tutor and the student see a clear banner naming the admin who is watching.',
        },
        {
          text: '**Recordings only happen with explicit consent.**',
          detail: 'Even when account-wide recording is on, a lesson will not record if any student in the room does not have recording consent recorded.',
        },
      ],
    },
    {
      id: 'one-person-two-roles',
      heading: 'If one person is both an Admin and a Tutor',
      uiPath: 'Tutors → Add me as a tutor  ·  Profile menu → Switch role',
      text: 'In a tutoring agency, an Admin who also teaches can add themselves under **Tutors** and use **Switch role** in their profile menu. Switching to Tutor view gives a quieter screen focused only on the lessons they teach — without changing their underlying Admin permissions when they switch back.',
      visual: {
        src: '/help/screenshots/tutors-team-list.png',
        alt: 'The Kanvise Tutors page showing agency tutors and admins who teach, alongside their assigned courses and status.',
        width: 936,
        height: 759,
        title: 'Agency Tutors & role clarity',
        caption: 'Assign courses cleanly under Tutors so each tutor only sees the students and lessons they are responsible for.',
      },
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can an agency Tutor connect their own Calendly?',
          a: 'Yes. Every person who teaches — Independent Tutor, teaching Admin, or agency Tutor — connects and manages their own Calendly under Settings → Availability.',
        },
        {
          q: 'Can an agency Tutor create a paid booking link?',
          a: 'No. Agency Tutors can create free booking links for themselves. Only agency Admins (with a verified payout bank account) can create paid booking links — and they can create them on behalf of any tutor in the agency.',
        },
      ],
    },
  ],
  action: { label: 'Open Team & Tutors', href: '/dashboard/tutors' },
  related: ['invite-your-team', 'get-paid', 'lesson-summaries'],
}
