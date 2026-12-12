import type { HelpArticle } from '../schema'

export const testYourClassroomArticle: HelpArticle = {
  slug: 'test-your-classroom',
  title: 'Test your classroom and use Lesson tools while teaching',
  summary: 'Check your setup privately before class, know what appears on Pre-entry, and use Lesson tools for notes, objectives, student links, and ending class.',
  intro: 'Two minutes in the private **Test classroom** before your first real lesson lets you check your microphone, camera, whiteboard, and screen sharing with zero pressure — and once teaching, **Lesson tools** keeps everything you need right beside the room.',
  audience: 'teaching',
  collection: 'classroom',
  icon: 'camera',
  minutes: 3,
  owner: 'Classroom Engineering',
  lastVerified: '2026-12-13',
  synonyms: [
    'test classroom',
    'try classroom',
    'pre-entry',
    'start lesson',
    'lesson tools',
    'whiteboard',
    'screen share',
    'end lesson',
    'camera starts off',
    'mic test',
    'plugnmeet',
    'live class tools',
  ],
  uiRefs: [
    { file: 'web/src/lib/tour.ts', label: 'Test classroom' },
    { file: 'web/src/app/class/[id]/PreEntry.tsx', label: 'Start lesson' },
    { file: 'web/src/app/class/[id]/LessonTools.tsx', label: 'Lesson plan' },
    { file: 'web/src/app/class/[id]/LessonTools.tsx', label: 'Notes' },
  ],
  sections: [
    {
      id: 'run-a-test',
      heading: '1. Open the private Test classroom ahead of time',
      text: 'The [Test classroom](/class/test){external} gives you the exact same audio, video, whiteboard, and screen-sharing room you use in real lessons. Nothing in the test room is recorded or saved.',
      steps: [
        {
          text: 'Open [Test classroom](/class/test){external} (or click **Test classroom** from your Getting started checklist on your Dashboard).',
        },
        {
          text: 'When your browser asks for **Microphone** and **Camera** permission, click **Allow**.',
          detail: 'Your camera always starts off by default so you are never caught off guard — turn it on inside the room whenever you are ready.',
        },
        {
          text: 'Speak to confirm your mic works, draw on the whiteboard, and test sharing a tab or window if you teach from slides.',
        },
      ],
      links: [
        { label: 'Open Test classroom', href: '/class/test', external: true },
        { label: 'Having audio or camera trouble? Open Classroom help', href: '/help/classroom-help', variant: 'outline' },
      ],
    },
    {
      id: 'pre-entry',
      heading: '2. Starting a real lesson from Pre-entry',
      text: 'When you click **Join** on a scheduled lesson, Kanvise opens the **Pre-entry** screen first. It confirms the lesson time and tells you immediately whether recording will run (or which student is missing recording consent).',
      media: {
        kind: 'image',
        src: '/help/screenshots/v2/help-classroom-preentry.png',
        alt: 'Full Kanvise Classroom Pre-entry screen showing the lesson title, time, Start lesson button, Back to lesson link, and recording status line.',
        width: 1100,
        height: 720,
        caption: 'Students cannot enter the classroom until you press Start lesson.',
      },
    },
    {
      id: 'lesson-tools',
      heading: '3. Use Lesson tools while teaching',
      text: 'Inside the live classroom, **Lesson tools** sits neatly beside the video room (and collapses with one click when you want extra space) so you never have to switch browser tabs during class.',
      media: {
        kind: 'image',
        src: '/help/screenshots/v2/classroom-tools-full.png',
        alt: 'Full-screen Kanvise classroom showing the docked Lesson tools panel on the left beside the live room, with Running timer, Recording indicator, Copy lesson link, Lesson plan, Last lesson, Notes, End lesson highlighted, and Today’s objectives.',
        width: 1280,
        height: 800,
        highlights: [
          { x: 2.6, y: 54.6, width: 19.8, height: 5.5, label: 'Press End lesson when done', labelPosition: 'right' },
        ],
        caption: 'Notes you jot and objectives you tick inside Lesson tools carry straight into your Lesson summary after class.',
      },
      steps: [
        {
          text: 'Check **Lesson plan**, **Last lesson**, and **Today’s objectives** without leaving the video room.',
        },
        {
          text: 'Write quick reminders in **Notes** — they autosave privately for you and appear beside your Lesson summary editor afterwards.',
        },
        {
          text: 'Scroll to **Students** inside Lesson tools if someone messages saying they lost their link — copy their personal link or issue a new one on the spot.',
        },
        {
          text: 'When class finishes, press **End lesson** to close the room for everyone and head straight to attendance and your Lesson summary.',
        },
      ],
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'What if I close the browser tab instead of clicking End lesson?',
          a: 'The room stays open briefly so you can rejoin straight from the lesson page. Always press End lesson when you finish so attendance and any recording wrap up cleanly.',
        },
        {
          q: 'Which browser works best for teaching on Kanvise?',
          a: 'Chrome or Edge on Windows/Mac, and Safari on iPhone or iPad, give the smoothest audio and screen sharing.',
        },
      ],
    },
  ],
  related: ['classroom-links-and-entry', 'students-joining', 'lesson-summaries'],
}
