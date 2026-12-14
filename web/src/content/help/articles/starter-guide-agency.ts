import type { HelpArticle } from '../schema'

export const starterGuideAgencyArticle: HelpArticle = {
  slug: 'starter-guide-agency',
  title: 'Tutoring Agency step-by-step starter guide',
  summary: 'Set up your agency workspace, invite tutors and co-admins, add your students, and understand role boundaries.',
  intro: 'Kanvise separates what Admins manage from what Tutors teach so your team stays focused and your payments and student roster stay protected. Follow these five steps to get your agency running smoothly.',
  audience: 'agency',
  collection: 'introduction',
  icon: 'team',
  minutes: 4,
  owner: 'Agency Operations',
  lastVerified: '2026-12-12',
  synonyms: [
    'agency starter guide',
    'tutoring agency setup',
    'agency onboarding',
    'setup school',
    'agency owner',
    'getting started agency',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/tutors/tutors-list-view.tsx', label: 'Add tutor' },
    { file: 'web/src/components/dashboard/tutors/tutors-list-view.tsx', label: 'Add me as a tutor' },
    { file: 'web/src/components/dashboard/team/team-view.tsx', label: 'Add team member' },
  ],
  sections: [
    {
      id: 'step-1-check-roles',
      heading: '1. Know what each role can see',
      text: 'Before inviting staff, review how Kanvise separates **Agency Admins**, **Agency Tutors**, and **Students** — especially around payments, private tutor notes, and assigned courses.',
      links: [
        { label: 'Roles & who can see what', href: '/help/who-can-see-what' },
        { label: 'Understanding the sections of Kanvise', href: '/help/understanding-kanvise', variant: 'outline' },
      ],
    },
    {
      id: 'step-2-invite-tutors-team',
      heading: '2. Invite your tutors (and add yourself if you teach)',
      text: 'Open [Tutors](/dashboard/tutors){external} to invite the teachers who will run lessons. If you are an Admin who also teaches students, click **Add me as a tutor** so you can switch between your Admin and Tutor views using one sign-in. Need another co-admin to help manage operations? Invite them from [Team](/dashboard/team){external}.',
      media: {
        kind: 'image',
        src: '/help/screenshots/v2/tour-tutors.png',
        alt: 'Full Kanvise Tutors page showing agency tutors, their assigned courses, and the Add tutor button highlighted at top right.',
        width: 1280,
        height: 800,
        highlights: [
          { x: 87.3, y: 5.0, width: 9.5, height: 5.5, label: 'Invite tutors here', labelPosition: 'left' },
        ],
        caption: 'Start under Tutors to build your teaching roster.',
      },
      links: [
        { label: 'Full guide: Add tutors, admins & switch roles', href: '/help/invite-your-team' },
        { label: 'Open Tutors in Kanvise', href: '/dashboard/tutors', external: true, variant: 'outline' },
      ],
    },
    {
      id: 'step-3-add-students',
      heading: '3. Add or import your students',
      text: 'Bring in your entire existing roster in minutes from [Students](/dashboard/students){external} using **Import a list** (CSV or copy-paste from Excel/Google Sheets, up to 500 rows), or add students one by one.',
      links: [
        { label: 'Full guide: Add or import students', href: '/help/add-students' },
        { label: 'Open Students in Kanvise', href: '/dashboard/students', external: true, variant: 'outline' },
      ],
    },
    {
      id: 'step-4-courses-and-booking',
      heading: '4. Create courses and schedule lessons for your tutors',
      text: 'Set up ongoing subjects under [Courses](/dashboard/courses){external} and assign each course to the right tutor and students. Admins can also create free or paid booking links on behalf of any tutor from [Lessons](/dashboard/lessons){external} using **New lesson → The student → Who teaches?**.',
      links: [
        { label: 'Open Courses in Kanvise', href: '/dashboard/courses', external: true, variant: 'outline' },
        { label: 'Open Lessons in Kanvise', href: '/dashboard/lessons', external: true, variant: 'outline' },
      ],
    },
    {
      id: 'step-5-agency-payouts',
      heading: '5. Connect your agency bank account',
      text: 'Open [Payments](/dashboard/payments){external} to verify your agency’s Nigerian bank account through Paystack. Only Admins can view Payments or set prices — agency Tutors never see bank details or amounts.',
      links: [
        { label: 'Open Payments in Kanvise', href: '/dashboard/payments', external: true, variant: 'outline' },
      ],
    },
  ],
  related: ['invite-your-team', 'add-students', 'who-can-see-what', 'understanding-kanvise'],
}
