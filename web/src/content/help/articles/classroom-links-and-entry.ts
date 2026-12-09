import type { HelpArticle } from '../schema'

export const classroomLinksAndEntryArticle: HelpArticle = {
  slug: 'classroom-links-and-entry',
  title: 'Personal join links, open links, and student entry',
  summary: 'Understand how personal links keep attendance accurate, when open links are used, and how to replace a link or switch devices smoothly.',
  whyThisMatters: 'Half of last-minute classroom panic comes from two students clicking the same link or opening a link on two devices at once. Knowing how Kanvise links work lets you fix any join issue in 10 seconds.',
  audience: 'teaching',
  collection: 'classroom',
  icon: 'join',
  minutes: 3,
  owner: 'Classroom Engineering',
  lastVerified: '2026-12-09',
  synonyms: [
    'join link',
    'personal link',
    'open link',
    'share link',
    'get a new link',
    'replace link',
    'wrong link',
    'join here instead',
    'two devices',
    'student early',
    'link expired',
    'link replaced',
    'guest link',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/lessons/student-links.tsx', label: 'Get a new link' },
    { file: 'web/src/app/class/[id]/StudentWaiting.tsx', label: 'Join here instead' },
    { file: 'web/src/app/join/lesson/[token]/LessonJoin.tsx', label: 'Ask your tutor for a new one' },
  ],
  sections: [
    {
      id: 'personal-vs-open',
      heading: 'Personal join links vs open share links',
      text: 'Kanvise uses two kinds of classroom links depending on whether students are already listed on the lesson:',
      comparison: {
        caption: 'Personal join links vs open share links',
        columns: ['Personal join link (one per student)', 'Open share link (free empty one-off lessons only)'],
        rows: [
          ['Created automatically for every student listed on a lesson', 'Created only when you schedule a free One lesson with no students added'],
          ['Tied to that specific student so attendance records who came and for how long', 'Anyone with the link types their name to join (up to 50 people)'],
          ['Works without an account or password — emailed automatically if they have an email', 'Great for quick trials or workshops where you do not have emails yet'],
          ['Can be refreshed individually with Get a new link', 'Never generated for paid lessons; Get a new link stops the old URL immediately'],
        ],
      },
    },
    {
      id: 'copy-or-replace',
      heading: 'Find, share, or replace a student’s link',
      uiPath: 'Lesson page → Students  (or inside Lesson tools → Students)',
      text: 'Each student listed on a lesson has their own row with quick **Copy**, **WhatsApp**, and **Email** actions (shown based on whether you saved their phone or email).',
      visual: {
        src: '/help/screenshots/lesson-student-links.png',
        alt: 'A Kanvise Lesson page showing individual student rows for Alex Thompson and Casey Davis with personal join link actions including Copy, WhatsApp, Email, and the actions menu.',
        width: 936,
        height: 860,
        title: 'Personal join links on the Lesson page',
        caption: 'Send each student their own link — never forward Alex’s personal link to Casey, or Kanvise will log both under Alex’s name.',
      },
      steps: [
        {
          text: 'Open the lesson from **Lessons** (or open **Lesson tools → Students** if you are already in the classroom).',
        },
        {
          text: 'Click **Copy**, **WhatsApp**, or **Email** next to the student’s name to send them their personal link.',
        },
        {
          text: 'If a link was shared with the wrong person, open the **⋯** menu on that student’s row and click **Get a new link**.',
          detail: 'The old link stops working immediately and anyone opening it is told: "This link was replaced. Ask your tutor for the new one."',
        },
      ],
    },
    {
      id: 'common-entry-situations',
      heading: 'What students see if they arrive early or switch devices',
      text: 'Students do not get kicked out if they click their link five minutes early or move from a phone to a laptop:',
      steps: [
        {
          text: '**Arriving before you start:** The student sees the lesson title and stays on the pre-start screen. As soon as you press **Start lesson**, their screen updates automatically and brings them straight into the room.',
        },
        {
          text: '**Switching from phone to laptop:** If a student opens their personal link on a second device while already connected on the first, Kanvise shows a **Join here instead** button. Pressing it moves them cleanly to the new device and disconnects the old tab.',
        },
        {
          text: '**Two people using the same personal link:** If you notice the student link card showing activity from another device, check that each student received their own personal link rather than a forwarded one.',
        },
      ],
      tip: 'Teaching a brand-new student? Send them our 1-minute shareable guide (**How students join a lesson**) straight from the lesson page — it requires no sign-in to read.',
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can a student join without creating a Kanvise password?',
          a: 'Yes. Personal join links and open share links open the classroom directly in the browser — no account or password required.',
        },
        {
          q: 'How early can a student open their link?',
          a: 'Students can open their link ahead of the start time and will enter automatically as soon as you press Start lesson.',
        },
      ],
    },
  ],
  action: { label: 'View shareable student join guide', href: '/help/share/join-your-lesson' },
  related: ['students-joining', 'test-your-classroom', 'schedule-a-lesson'],
}
