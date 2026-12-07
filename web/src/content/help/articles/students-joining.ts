import type { HelpArticle } from '../schema'

/**
 * Stage 2 Sample Article — Student (Shareable Guide!)
 * Calm, mobile-first guide tutors can send to a student via WhatsApp or Copy link.
 */
export const studentsJoiningArticle: HelpArticle = {
  slug: 'students-joining',
  title: 'How to join your lesson (and hand in homework)',
  summary: 'A short, friendly guide for students: opening your link, allowing your microphone, and sending homework.',
  whyThisMatters: 'Your lesson opens straight in your web browser — there is nothing to download or install. Open your link a couple of minutes before your lesson starts and you will be ready to go.',
  audience: 'student',
  collection: 'classroom',
  icon: 'join',
  minutes: 2,
  owner: 'Kanvise Product Team',
  lastVerified: '2026-12-07',
  featured: true,
  shareable: true,
  synonyms: [
    'join lesson',
    'join classroom',
    'student guide',
    'first lesson',
    'link',
    'homework',
    'hand in',
    'upload photo',
    'assignment',
    'learner',
    'live class',
    'another device',
    'waiting',
  ],
  uiRefs: [
    { file: 'web/src/components/student/student-home-view.tsx', label: 'Join lesson' },
    { file: 'web/src/app/join/lesson/[token]/LessonJoin.tsx', label: 'Join here instead' },
    { file: 'web/src/components/student/student-homework-detail-client.tsx', label: 'Hand in' },
  ],
  sections: [
    {
      id: 'join-your-lesson',
      heading: 'Join your lesson in three steps',
      text: 'For the smoothest experience, use **Google Chrome** on a laptop or Android phone, or **Safari** on an iPhone or iPad. Avoid opening your link inside WhatsApp’s built-in browser.',
      visual: {
        kind: 'student-join-flow',
        title: 'What joining a lesson looks like',
        caption: 'Your camera always starts off when you enter, so you can settle in before turning it on.',
        callouts: [
          { number: 1, label: 'Open your link', detail: 'Tap Join lesson in your email, open the link your tutor sent, or tap Join lesson on your Kanvise Home screen once the lesson is live.' },
          { number: 2, label: 'Allow your microphone', detail: 'When your browser asks to use your microphone and camera, tap Allow.' },
          { number: 3, label: 'Turn your camera on when ready', detail: 'Your camera starts off by default. Use the camera button inside the room whenever you are ready.' },
        ],
      },
      steps: [
        {
          text: 'Open the personal link your tutor sent you, or sign in to Kanvise and tap **Join lesson** when your lesson goes live.',
          detail: 'If your tutor gave you a personal link, you do not need to sign in first.',
        },
        {
          text: 'If you arrive early and see that your tutor has not started yet, stay on the page.',
          detail: 'Kanvise checks automatically every few seconds and brings you straight in as soon as your tutor starts.',
        },
        {
          text: 'When your browser asks for microphone and camera permission, tap **Allow**.',
          detail: 'Headphones help stop echo so you and your tutor can hear each other clearly.',
        },
      ],
      tip: 'If the page says you are already in this lesson on another device, tap Join here instead to switch to the phone or laptop you are holding now.',
    },
    {
      id: 'hand-in-homework',
      heading: 'Hand in homework from your phone or laptop',
      text: 'When your tutor sets homework, it shows up under **Homework** in your student account (and in **To do** on your Home screen).',
      steps: [
        {
          text: 'Open **Homework** and tap the task you want to complete.',
        },
        {
          text: 'Type your answer, or attach photos of handwritten work and files (up to 10 files).',
          detail: 'You can take clear photos of your notebook straight from your phone.',
        },
        {
          text: 'Press **Hand in** and confirm.',
          detail: 'You can edit your work until your tutor marks it or closes the homework.',
        },
      ],
      callout: {
        tone: 'info',
        title: 'Past the due date, or asked to redo?',
        body: 'You can still hand in open homework after the due date (your tutor will see when it arrived). If your tutor asks you to redo a piece of work, you will see their note at the top of the page so you can update and hand it in again.',
      },
    },
    {
      id: 'stuck-before-lesson',
      heading: 'If something is not working right before your lesson',
      faqs: [
        {
          q: 'My link says it does not work or was replaced',
          a: 'Each student gets their own link. Ask your tutor to open the lesson and send you a fresh link.',
        },
        {
          q: 'My tutor cannot hear me, or I cannot hear them',
          a: 'Open our quick Classroom help page to fix blocked microphones, silent sound, or Safari settings in under a minute.',
        },
        {
          q: 'Where do I find what we covered after the lesson?',
          a: 'Open Lessons → Past and tap the lesson to read your tutor’s completed summary (and watch the recording if your tutor made it available).',
        },
      ],
    },
  ],
  related: ['test-your-classroom', 'who-can-see-what'],
}
