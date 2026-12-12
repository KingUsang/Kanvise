import type { HelpArticle } from '../schema'

export const inviteYourTeamArticle: HelpArticle = {
  slug: 'invite-your-team',
  title: 'Add tutors, invite admins, and switch roles',
  summary: 'Step-by-step visual walkthrough for inviting tutors, adding yourself as a tutor, inviting co-admins, and handing off lessons when someone leaves.',
  intro: 'In a tutoring agency, every tutor gets their own sign-in and sees only the courses and students you assign to them. Follow the quick walkthrough below to invite tutors, add yourself if you also teach, or invite another Admin.',
  prerequisites: [
    'This guide is for **tutoring agency** accounts. Independent Tutors teach solo and do not need the Tutors or Team pages.',
    'Only agency **Admins** can invite or remove tutors and team members.',
  ],
  audience: 'agency',
  collection: 'people',
  icon: 'team',
  minutes: 4,
  owner: 'Agency Operations',
  lastVerified: '2026-12-12',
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
    { file: 'web/src/components/dashboard/lessons/lesson-wizard-steps.tsx', label: 'Add tutor' },
  ],
  sections: [
    {
      id: 'quick-walkthrough',
      heading: 'Watch the 7-second walkthrough',
      text: 'See the entire flow from your Dashboard to inviting a tutor and tracking their pending invitation.',
      media: {
        kind: 'video',
        src: '/help/clips/add-tutor-walkthrough.webm',
        poster: '/help/screenshots/v2/tour-tutors.png',
        alt: 'Short walkthrough video moving from Dashboard to Tutors in the sidebar, clicking Add tutor, opening the Add tutor form, and viewing the Invited tab.',
        width: 1280,
        height: 800,
        durationLabel: '7 sec',
        caption: 'Silent walkthrough: Dashboard → Tutors → Add tutor → Invited tab.',
      },
    },
    {
      id: 'add-tutor-from-tutors',
      heading: 'Method 1: Add a tutor from the Tutors page',
      text: 'Use this whenever you are onboarding a new tutor to your agency. You can also assign them to existing courses right inside the same pop-up.',
      steps: [
        {
          text: 'From your [Dashboard](/dashboard){external}, look under **People** in the left sidebar and click **Tutors**.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/tour-home.png',
            alt: 'Full Kanvise Dashboard with an orange highlight box pointing to Tutors under People in the left sidebar.',
            width: 1280,
            height: 800,
            highlights: [
              { x: 0.6, y: 57.8, width: 19.3, height: 5.5, number: 1, label: 'Click Tutors', labelPosition: 'right' },
            ],
            caption: 'Open Tutors under the People group in your sidebar.',
          },
        },
        {
          text: 'On the [Tutors](/dashboard/tutors){external} page, click the **Add tutor** button at the top right.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/tour-tutors.png',
            alt: 'Full Kanvise Tutors page with an orange highlight box pointing to the Add tutor button at top right.',
            width: 1280,
            height: 800,
            highlights: [
              { x: 87.3, y: 5.0, width: 9.5, height: 5.5, number: 2, label: 'Click Add tutor', labelPosition: 'left' },
            ],
            caption: 'You will see all active, invited, and removed tutors here.',
          },
        },
        {
          text: 'Enter the tutor’s **name**, **email address**, and **timezone**, tick any **Courses** you want them to teach right away, then click **Add tutor**.',
          detail: 'You do not have to assign courses immediately — you can assign or change courses later from either the tutor’s page or any course page.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/tutors-step3-modal.png',
            alt: 'The Add tutor dialog open over the Tutors page showing fields for First name, Last name, Email, Timezone, Courses checkboxes, and the Add tutor submit button.',
            width: 1280,
            height: 800,
            caption: 'Kanvise immediately emails them a personal invitation link to join your agency.',
          },
        },
        {
          text: 'Track pending invitations under the **Invited** tab until they accept.',
          detail: 'If they missed the email or you spotted a typo, open the **⋯** menu on their row to edit their email address or resend the invitation.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/tutors-step4-invited.png',
            alt: 'Full Kanvise Tutors page with the Invited tab selected and highlighted, listing tutors whose invitations are still pending.',
            width: 1280,
            height: 800,
            highlights: [
              { x: 34.8, y: 17.4, width: 6.5, height: 5.5, number: 4, label: 'Check Invited tab', labelPosition: 'right' },
            ],
            caption: 'Once the tutor accepts their email invite, they move automatically into the Active tab.',
          },
        },
      ],
    },
    {
      id: 'add-tutor-in-lesson-wizard',
      heading: 'Method 2: Add a tutor while scheduling a lesson',
      text: 'If you are already inside [New lesson](/dashboard/lessons?new=1){external} and realise the tutor you want is not in Kanvise yet, you do not have to abandon the form.',
      callout: {
        tone: 'tip',
        title: 'Add a tutor without leaving New lesson',
        body: 'On the tutor picker inside **New lesson**, scroll right underneath the list of tutors and click the **Add tutor** row (or **Add me as a tutor** if you want to teach it yourself). Kanvise opens the invite form in place and selects that tutor automatically once saved.',
      },
    },
    {
      id: 'both-manage-and-teach',
      heading: 'If you are an Admin who also teaches',
      text: 'Many agency owners teach their own students as well as managing other tutors. Instead of creating a second email account, add yourself as a tutor inside the same agency.',
      steps: [
        {
          text: 'Open [Tutors](/dashboard/tutors){external} and click **Add me as a tutor** (in the page actions menu or the empty-state prompt).',
        },
        {
          text: 'Confirm in the pop-up dialog — you can now be assigned to courses, schedule your own lessons, set your weekly hours, and connect your own Calendly.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/tutors-add-me-dialog.png',
            alt: 'The Add me as a tutor confirmation dialog open over the Tutors page explaining that you can teach courses and switch between Admin and Tutor views.',
            width: 1280,
            height: 800,
            caption: 'One sign-in lets you manage the agency as an Admin and teach your own classes as a Tutor.',
          },
        },
        {
          text: 'Whenever you want a quieter screen showing only the lessons you teach, click your name at the bottom-left of the sidebar and choose **Switch role**.',
          detail: 'Switching to Tutor view does not remove your Admin permissions — click Switch role again whenever you want to return to Admin view.',
        },
      ],
    },
    {
      id: 'add-admins',
      heading: 'Add another Admin (co-founder or operations coordinator)',
      text: 'Need someone who can manage all students, courses, schedules, and agency payments? Invite them from [Team](/dashboard/team){external} instead of Tutors.',
      steps: [
        {
          text: 'Look under **People** in the left sidebar and click **Team**.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/tour-home.png',
            alt: 'Full Kanvise Dashboard with an orange highlight box pointing to Team under People in the left sidebar.',
            width: 1280,
            height: 800,
            highlights: [
              { x: 0.6, y: 63.6, width: 19.3, height: 5.5, number: 1, label: 'Click Team', labelPosition: 'right' },
            ],
          },
        },
        {
          text: 'Click **Add team member** at the top right of the Team page.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/tour-team.png',
            alt: 'Full Kanvise Team page with an orange highlight box pointing to the Add team member button at top right.',
            width: 1280,
            height: 800,
            highlights: [
              { x: 81.9, y: 5.0, width: 14.9, height: 5.5, number: 2, label: 'Click Add team member', labelPosition: 'left' },
            ],
          },
        },
        {
          text: 'Enter their name and email address and send the invite.',
          detail: 'See [Roles and who can see what](/help/who-can-see-what) before inviting someone as an Admin — Admins have full access across students, schedules, and Payments.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/team-add-member-modal.png',
            alt: 'The Add team member dialog open over the Team page showing fields for First name, Last name, and Email.',
            width: 1280,
            height: 800,
            caption: 'If a co-admin also teaches classes, they can add themselves as a tutor under Tutors once they join.',
          },
        },
      ],
    },
    {
      id: 'removing-a-tutor',
      heading: 'Removing a tutor without stranding upcoming lessons',
      text: 'When a tutor leaves your agency, open the **⋯** menu on their row in [Tutors](/dashboard/tutors){external} and choose **Remove**. If they still have upcoming lessons, Kanvise walks you through handing those lessons over to another tutor first so no student loses their class.',
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can one tutor work for two different agencies on Kanvise?',
          a: 'Yes. One sign-in works across multiple Kanvise accounts — they simply pick which agency to view from the account switcher at the top of the sidebar.',
        },
        {
          q: 'Do agency tutors see how much a student paid for a lesson?',
          a: 'No. Tutors only see a read-only Paid label on paid lessons they teach — never the amount, payer details, or your bank account. See Roles and who can see what for the full breakdown.',
        },
      ],
    },
  ],
  related: ['who-can-see-what', 'add-students', 'starter-guide-agency', 'understanding-kanvise'],
}
