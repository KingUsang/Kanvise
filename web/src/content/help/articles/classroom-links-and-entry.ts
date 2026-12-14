import type { HelpArticle } from '../schema'

export const classroomLinksAndEntryArticle: HelpArticle = {
  slug: 'classroom-links-and-entry',
  title: 'Personal join links, open links, and student entry',
  summary: 'Understand how personal links keep attendance accurate, when open links are used, how to replace a link, and how students switch devices.',
  intro: 'Half of last-minute classroom hiccups happen when two students click the same forwarded link or open a lesson on two devices at once. Knowing how Kanvise join links work lets you resolve any entry issue in seconds.',
  audience: 'teaching',
  collection: 'classroom',
  icon: 'join',
  minutes: 3,
  owner: 'Classroom Engineering',
  lastVerified: '2026-12-13',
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
      text: 'Kanvise creates the right kind of classroom link automatically depending on whether students are listed on the lesson:',
      comparison: {
        caption: 'Comparing personal join links and open share links',
        columns: ['Personal join link (one per student)', 'Open share link (free empty one-off lessons only)'],
        rows: [
          ['Generated automatically for every student listed on a lesson', 'Created only when you schedule a free One lesson with no students added'],
          ['Tied to that specific student so attendance logs who came and for how long', 'Anyone holding the link types their name to join (up to 50 people)'],
          ['Needs no account or password — emailed automatically if they have an email', 'Ideal for quick trials or open workshops where you do not have emails yet'],
          ['Refresh individually with **Get a new link**', 'Never generated for paid lessons; **Get a new link** stops the old URL immediately'],
        ],
      },
    },
    {
      id: 'find-or-replace',
      heading: 'Copy, send, or replace a student’s personal link',
      text: 'Open any upcoming lesson from [Lessons](/dashboard/lessons){external} (or open **Lesson tools → Students** while already inside the classroom). Every student has their own row with **Copy**, **WhatsApp**, and **Email** actions.',
      media: {
        kind: 'image',
        src: '/help/screenshots/v2/lesson-personal-links-full.png',
        alt: 'Full Kanvise Lesson page showing personal join link controls for Alex Thompson and Casey Davis with Copy, Email, WhatsApp, and the actions menu.',
        width: 1280,
        height: 800,
        caption: 'Always send each student their own link — forwarding Alex’s link to Casey will log both under Alex’s name.',
      },
      steps: [
        {
          text: 'Click **Copy**, **WhatsApp**, or **Email** next to the student’s name to send them their personal link.',
        },
        {
          text: 'If a link was accidentally shared with the wrong person, click the **⋯** menu on that student’s row and choose **Get a new link**.',
          detail: 'The old link stops working immediately and anyone trying to open it is told to ask their tutor for the new one.',
        },
      ],
    },
    {
      id: 'early-or-switching-devices',
      heading: 'Arriving early or switching from phone to laptop',
      steps: [
        {
          text: '**Arriving before you start:** The student stays on the pre-start screen and enters automatically the moment you press **Start lesson** — no refreshing needed.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/help-classroom-waiting.png',
            alt: 'Kanvise student pre-start screen reading Michael hasn’t started yet with the pulsing Checking every few seconds status.',
            width: 1100,
            height: 720,
          },
        },
        {
          text: '**Switching devices mid-lesson:** If a student opens their personal link on a laptop while still connected on a phone, they tap **Join here instead** to move cleanly onto the new device.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/help-classroom-elsewhere.png',
            alt: 'Kanvise screen reading You are already in this lesson on another device with Join here instead highlighted.',
            width: 1100,
            height: 720,
            highlights: [
              { x: 32.6, y: 52.5, width: 14.0, height: 6.1, label: 'Tap Join here instead', labelPosition: 'bottom' },
            ],
          },
        },
      ],
      links: [
        { label: 'Shareable guide to send to new students', href: '/help/share/join-your-lesson' },
        { label: 'Open Classroom help (60s fixes)', href: '/help/classroom-help', variant: 'outline' },
      ],
    },
  ],
  related: ['students-joining', 'test-your-classroom', 'schedule-a-lesson'],
}
