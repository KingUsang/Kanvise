import type { HelpArticle } from '../schema'

export const inviteYourTeamArticle: HelpArticle = {
  slug: 'invite-your-team',
  title: 'Invite tutors, add admins, and switch roles in an agency',
  summary: 'Add tutors who teach, add yourself as a tutor if you both manage and teach, invite other admins, and switch cleanly between Admin and Tutor views.',
  whyThisMatters: 'Running a tutoring agency works best when tutors see a clean, focused teaching workspace while admins manage students, courses, bookings, and payouts — without sharing passwords or exposing sensitive details.',
  prerequisites: [
    'This guide applies to **tutoring agency** accounts (Independent Tutors teach solo and do not need the Tutors or Team pages).',
    'Only agency **Admins** can invite or remove tutors and team members.',
  ],
  audience: 'agency',
  collection: 'people',
  icon: 'team',
  minutes: 3,
  owner: 'Agency Operations',
  lastVerified: '2026-12-09',
  synonyms: [
    'invite tutor',
    'add tutor',
    'add teacher',
    'add staff',
    'add admin',
    'team member',
    'add me as a tutor',
    'switch role',
    'agency owner',
    'remove tutor',
    'hand off lessons',
    'reassign lessons',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/tutors/tutors-list-view.tsx', label: 'Add tutor' },
    { file: 'web/src/components/dashboard/tutors/tutors-list-view.tsx', label: 'Add me as a tutor' },
    { file: 'web/src/components/dashboard/team/team-view.tsx', label: 'Add team member' },
  ],
  sections: [
    {
      id: 'invite-tutors',
      heading: 'Invite tutors to teach for your agency',
      uiPath: 'Dashboard → Tutors → Add tutor',
      text: 'Every tutor gets their own sign-in and only sees the courses, students, and lessons assigned to them. They never see your Payments page, bank details, or other tutors’ students.',
      visual: {
        src: '/help/screenshots/tutors-team-list.png',
        alt: 'The Kanvise Tutors list showing Active, Invited, and Removed filter tabs, Add tutor button, and a table of agency tutors with their assigned courses and status badges.',
        width: 936,
        height: 759,
        title: 'Managing agency tutors',
        caption: 'Track active tutors, resend pending invitations, assign courses, or add yourself as a tutor from one screen.',
      },
      steps: [
        {
          text: 'Open **Tutors** in the sidebar and click **Add tutor**.',
        },
        {
          text: 'Enter the tutor’s name, email address, and default time zone, then tick any courses they should teach right away.',
          detail: 'You can assign more courses later from either the tutor’s page or any course’s Summary tab.',
        },
        {
          text: 'Send the invitation.',
          detail: 'The tutor appears under the **Invited** tab until they accept. You can resend the invite or edit their email before they accept.',
        },
      ],
    },
    {
      id: 'both-manage-and-teach',
      heading: 'If you are an Admin who also teaches',
      uiPath: 'Tutors → Add me as a tutor  ·  Profile menu → Switch role',
      text: 'Many agency founders teach their own students as well as managing other tutors. Instead of creating a second email account, add yourself as a tutor on your own agency.',
      steps: [
        {
          text: 'Open **Tutors** and click **Add me as a tutor** (in the page actions or empty state).',
        },
        {
          text: 'Confirm — you can now be assigned to courses, schedule your own lessons, set your own weekly hours, and connect your own Calendly.',
        },
        {
          text: 'Use your profile menu at the bottom of the sidebar whenever you want to **Switch role** between your full **Admin** view and your focused **Tutor** teaching view.',
        },
      ],
      tip: 'As an agency Admin, you can also create free or paid **Booking links** for any tutor in your agency from **Lessons → New lesson → The student → Who teaches?** — bookings automatically use that tutor’s availability and appear on their calendar.',
    },
    {
      id: 'add-admins',
      heading: 'Add another Admin to help run the agency',
      uiPath: 'Dashboard → Team → Add team member',
      text: 'Need a co-founder or operations coordinator who can schedule lessons for everyone, manage students, and handle Payments? Invite them under **Team** rather than **Tutors**.',
      steps: [
        {
          text: 'Open **Team** from the sidebar and click **Add team member**.',
        },
        {
          text: 'Enter their name and email address and send the invitation.',
          detail: 'Admins have full visibility across students, courses, schedules, and Payments. If they also teach, they can add themselves as a tutor afterwards.',
        },
      ],
    },
    {
      id: 'removing-a-tutor',
      heading: 'Removing a tutor without losing upcoming lessons',
      text: 'When a tutor leaves your agency, open their row under **Tutors** and choose **Remove**. If they still have upcoming lessons, Kanvise walks you through handing those lessons off to another tutor first so no student is left stranded.',
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can one person be a tutor at two different agencies on Kanvise?',
          a: 'Yes. Kanvise supports multiple accounts under one sign-in. They simply choose which account to work in from the account switcher.',
        },
        {
          q: 'Do agency tutors see how much a student paid for a lesson?',
          a: 'No. Tutors only see a read-only Paid label on paid lessons they teach — never the amount, payer details, or your bank account.',
        },
      ],
    },
  ],
  action: { label: 'Open Tutors', href: '/dashboard/tutors' },
  related: ['who-can-see-what', 'booking-links-and-calendly', 'add-students'],
}
