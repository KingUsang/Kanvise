import type { HelpArticle } from '../schema'

export const testYourClassroomArticle: HelpArticle = {
  slug: 'test-your-classroom',
  title: 'Test your classroom and use Lesson tools while teaching',
  summary: 'Try the classroom ahead of time, know what appears on Pre-entry, and use Lesson tools for notes, objectives, student links, and ending class.',
  whyThisMatters: 'Spending two minutes inside the test classroom before your first real lesson lets you check your microphone, camera, whiteboard, and screen sharing with zero pressure.',
  audience: 'teaching',
  collection: 'classroom',
  icon: 'camera',
  minutes: 3,
  owner: 'Classroom Engineering',
  lastVerified: '2026-12-09',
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
      heading: 'Step 1: Open the test classroom before your first lesson',
      uiPath: 'Home → Test classroom  (or /class/test)',
      text: 'The test classroom gives you a private room with the exact same audio, video, whiteboard, and screen-sharing tools you use in real lessons. Nothing in the test classroom is recorded or saved.',
      steps: [
        {
          text: 'Open **Test classroom** from your Home checklist (or open `/class/test` while signed in).',
        },
        {
          text: 'When your browser asks for **Microphone** and **Camera** permission, click **Allow**.',
          detail: 'Your camera always starts off by default so you are never caught off guard — turn it on inside the room whenever you are ready.',
        },
        {
          text: 'Speak to confirm your microphone level moves, open the whiteboard, and try sharing a browser tab or window if you plan to teach from slides.',
        },
      ],
      tip: 'Use **Chrome** or **Edge** on desktop (or **Safari** on iPhone/iPad) for the smoothest audio and screen sharing.',
    },
    {
      id: 'pre-entry',
      heading: 'Step 2: Starting a real lesson from Pre-entry',
      uiPath: 'Lesson page → Open classroom → Start lesson',
      text: 'When you open a scheduled lesson, Kanvise shows the **Pre-entry** screen first. It confirms the lesson title, time, and whether recording will run (and alerts you immediately if any student is missing recording consent).',
      visual: {
        src: '/help/screenshots/classroom-pre-entry.png',
        alt: 'The Kanvise Classroom Pre-entry screen showing the lesson title, recording status confirmation, and the Start lesson button.',
        width: 1000,
        height: 720,
        title: 'Pre-entry before starting the room',
        caption: 'Students cannot enter the classroom until you press Start lesson — giving you a moment to check your setup first.',
      },
    },
    {
      id: 'lesson-tools',
      heading: 'Step 3: Use Lesson tools while you teach',
      uiPath: 'Inside the classroom → Lesson tools panel',
      text: 'While teaching, **Lesson tools** sits neatly beside the video room (or opens as a drawer on smaller screens) so you never have to leave the classroom to check objectives, jot notes, or resend a student’s join link.',
      visual: {
        src: '/help/screenshots/classroom-lesson-tools.png',
        alt: 'The Kanvise Lesson tools sidebar showing Running timer, Recording indicator, Copy lesson link, Lesson plan, Last lesson, Notes, End lesson button, and Today’s objectives checkboxes.',
        width: 320,
        height: 780,
        title: 'Inside Lesson tools',
        caption: 'Everything you jot in Notes or tick under Today’s objectives carries straight into your Lesson summary when you end class.',
        frame: 'mobile',
      },
      steps: [
        {
          text: 'Use **Lesson plan** and **Last lesson** to glance at today’s structure or what you covered last time without opening extra tabs.',
        },
        {
          text: 'Jot quick reminders in **Notes** — they autosave privately for you and appear beside your Lesson summary editor after class.',
        },
        {
          text: 'Scroll down to **Students** inside Lesson tools if a student messages saying they lost their link — you can copy their personal link or issue a new one right there.',
        },
        {
          text: 'When class finishes, press **End lesson** to close the room for everyone and head straight to your attendance breakdown and Lesson summary.',
        },
      ],
      callout: {
        tone: 'info',
        title: 'Running into audio, camera, or connection trouble?',
        body: 'You do not need to hunt through settings during a lesson. Open our step-by-step **Classroom help** troubleshooter for 60-second fixes on Chrome, Safari, iPhone, and Android.',
      },
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Why does my camera start turned off when I enter?',
          a: 'Kanvise starts cameras off by default for both tutors and students so everyone can settle in first. Tap the camera icon in the room toolbar whenever you want video on.',
        },
        {
          q: 'What happens if my internet drops for 20 seconds mid-lesson?',
          a: 'Kanvise shows a "Reconnecting…" banner and reconnects automatically as soon as your connection returns — you do not need to restart the lesson.',
        },
        {
          q: 'What if I close the browser tab instead of clicking End lesson?',
          a: 'The room stays open briefly so you can rejoin right away from the lesson page. Always press End lesson when you finish so attendance and recording wrap up cleanly.',
        },
      ],
    },
  ],
  action: { label: 'Open Classroom help', href: '/help/classroom-help' },
  related: ['classroom-links-and-entry', 'students-joining', 'lesson-summaries'],
}
