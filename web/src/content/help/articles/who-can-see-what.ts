import type { HelpArticle } from '../schema'

/**
 * Stage 2 Sample Article — Tutoring Agency Admin & Tutor (also useful for Independent Tutors)
 * Honest, crystal-clear role visibility matrix answering trust & privacy questions.
 */
export const whoCanSeeWhatArticle: HelpArticle = {
  slug: 'who-can-see-what',
  title: 'Privacy and permissions: who can see what',
  summary: 'Exactly what Admins, Tutors and Students can see across payments, notes, recordings and courses.',
  whyThisMatters: 'Whether you run a tutoring agency with ten tutors or teach on your own, you should never have to guess who can view your income, read your private notes, or see another student.',
  audience: 'agency',
  collection: 'money-and-privacy',
  icon: 'shield',
  minutes: 3,
  owner: 'Kanvise Product Team',
  lastVerified: '2026-12-07',
  featured: true,
  synonyms: [
    'permissions',
    'privacy',
    'roles',
    'admin',
    'tutor',
    'student',
    'who can see',
    'payments visibility',
    'private notes',
    'student notes',
    'lesson notes',
    'switch role',
    'recordings',
    'confidential',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/students/student-notes-panel.tsx', label: 'Student notes' },
    { file: 'web/src/components/dashboard/tutors/tutors-list-view.tsx', label: 'Add me as a tutor' },
    { file: 'web/src/components/shell/shell-menus.tsx', label: 'Switch role' },
  ],
  action: { label: 'Open Tutors', href: '/dashboard/tutors' },
  sections: [
    {
      id: 'role-matrix',
      heading: 'At a glance: Admin, Tutor and Student access',
      text: 'In an Independent Tutor account, you hold full Admin access for everything. In a tutoring agency, Admins see the whole agency, Tutors see only the courses and students assigned to them, and Students see only their own learning.',
      matrix: {
        caption: 'Who can see and manage each part of Kanvise',
        columns: ['Agency Admin', 'Agency Tutor', 'Student'],
        rows: [
          {
            capability: 'Payments, bank account & prices',
            detail: 'Payout bank details, payment links, totals and refunds',
            values: [
              { state: 'yes', label: 'Full access' },
              { state: 'no', label: 'Hidden' },
              { state: 'no', label: 'Own checkout only' },
            ],
          },
          {
            capability: 'Courses & course plans',
            detail: 'Creating courses, assigning tutors and editing plans',
            values: [
              { state: 'yes', label: 'All agency courses' },
              { state: 'own', label: 'Assigned courses only' },
              { state: 'own', label: 'Own courses (read-only)' },
            ],
          },
          {
            capability: 'Lessons & Calendar',
            detail: 'Scheduling, rescheduling and joining lessons',
            values: [
              { state: 'yes', label: 'All agency lessons' },
              { state: 'own', label: 'Own lessons & free course lessons' },
              { state: 'own', label: 'Own lessons only' },
            ],
          },
          {
            capability: 'Private Student notes & Lesson notes',
            detail: 'Internal teaching notes and reminders',
            values: [
              { state: 'yes', label: 'All notes' },
              { state: 'own', label: 'Notes on own students' },
              { state: 'no', label: 'Never visible' },
            ],
          },
          {
            capability: 'Completed Lesson summaries',
            detail: 'Published recap of what was covered',
            values: [
              { state: 'yes', label: 'All summaries' },
              { state: 'own', label: 'Own lessons' },
              { state: 'own', label: 'Own lessons after Complete' },
            ],
          },
          {
            capability: 'Recordings & attendance',
            detail: 'Video playback and join/leave times',
            values: [
              { state: 'yes', label: 'All agency recordings' },
              { state: 'own', label: 'Own lessons only' },
              { state: 'own', label: 'Own lesson if tutor enabled watch' },
            ],
          },
          {
            capability: 'Resources library',
            detail: 'Worksheets, slides and uploaded files',
            values: [
              { state: 'yes', label: 'All agency files' },
              { state: 'own', label: 'Own files + Shared with the team' },
              { state: 'own', label: 'Files attached to own courses' },
            ],
          },
          {
            capability: 'Tutors, Team & account Settings',
            detail: 'Inviting staff, Kavi defaults, data export/deletion',
            values: [
              { state: 'yes', label: 'Full access' },
              { state: 'own', label: 'Personal profile & Availability only' },
              { state: 'no', label: 'Own Me page only' },
            ],
          },
        ],
      },
    },
    {
      id: 'what-stays-private-from-students',
      heading: 'What students never see',
      text: 'Students get a calm, focused portal showing only their own lessons, homework, quizzes and shared course files. Kanvise deliberately hides staff-only context:',
      steps: [
        {
          text: '**Student notes** and **Lesson notes** are strictly staff-only — students never see them.',
        },
        {
          text: 'Draft lesson summaries stay hidden until you press **Complete**.',
        },
        {
          text: 'On a course plan, topics marked **Needs work** are hidden from the student view so progress stays encouraging.',
        },
        {
          text: 'In a group lesson, each student sees only their own attendance line on the recording card — never another student’s private details.',
        },
      ],
    },
    {
      id: 'admins-who-also-teach',
      heading: 'If you are an agency Admin who also teaches',
      text: 'You do not need two email addresses to run an agency and teach your own students.',
      steps: [
        {
          text: 'Open **Tutors** and press **Add me as a tutor**.',
          detail: 'No invitation email is sent — your account gains Tutor access immediately.',
        },
        {
          text: 'Use **Switch role** in the account menu at the bottom of the sidebar whenever you want to flip between your **Admin** view and your **Tutor** view.',
        },
      ],
      tip: 'Opening a link to an admin-only page (such as Payments) while in Tutor view automatically switches you back to Admin view if you hold both roles.',
    },
    {
      id: 'multiple-accounts',
      heading: 'People who belong to more than one tutoring account',
      text: 'Permissions always belong to the currently selected tutoring account — never globally. For example, a tutor who runs their own Independent Tutor account and also teaches for a tutoring agency sees Payments only in their own account, never in the agency where they are a Tutor.',
    },
  ],
  related: ['invite-your-team', 'lesson-summaries', 'get-paid'],
}
