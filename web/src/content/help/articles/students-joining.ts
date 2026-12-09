import type { HelpArticle } from '../schema'

export const studentsJoiningArticle: HelpArticle = {
  slug: 'students-joining',
  title: 'How students join a lesson',
  summary: 'A short, plain-English guide you can send straight to a student — covers joining by link or from Student Home on phone or laptop.',
  whyThisMatters: 'First lessons go much more smoothly when your student already knows what to tap, how to allow their microphone, and that their camera starts turned off.',
  audience: 'student',
  collection: 'classroom',
  icon: 'join',
  minutes: 2,
  owner: 'Student Experience',
  lastVerified: '2026-12-09',
  featured: true,
  shareable: true,
  synonyms: [
    'join lesson',
    'join class',
    'student join',
    'how do i join',
    'classroom link',
    'no account join',
    'phone join',
    'mobile classroom',
    'student guide',
    'share with student',
    'allow microphone',
    'camera starts off',
    'tutor has not started',
    'join here instead',
  ],
  uiRefs: [
    { file: 'web/src/components/student/student-home-view.tsx', label: 'Join lesson' },
    { file: 'web/src/app/class/[id]/StudentWaiting.tsx', label: 'Join here instead' },
    { file: 'web/src/app/join/lesson/[token]/LessonJoin.tsx', label: 'Ask your tutor for a new one' },
  ],
  sections: [
    {
      id: 'two-ways-to-join',
      heading: 'Join from your link or from Kanvise Home',
      text: 'You do not need to download an app — Kanvise lessons open straight in **Chrome**, **Safari**, or **Edge** on your phone, tablet, or laptop.',
      visual: {
        src: '/help/screenshots/student-home-join.png',
        alt: 'Kanvise Student Home on a phone showing the Next lesson card for Factorising marked Live with a white Join lesson button, upcoming lessons below, and bottom navigation tabs for Home, Lessons, Homework, Courses, and Me.',
        width: 390,
        height: 760,
        title: 'Joining from Student Home on a phone',
        caption: 'If you have a Kanvise student account, tap Join lesson on Home as soon as your tutor starts the class.',
        frame: 'mobile',
        callouts: [
          {
            number: 1,
            label: 'Live status badge',
            detail: 'Shows as soon as your tutor has opened the classroom.',
            x: 38,
            y: 38,
          },
          {
            number: 2,
            label: 'Join lesson button',
            detail: 'Tap once to enter straight into the classroom in your browser.',
            x: 24,
            y: 47,
          },
          {
            number: 3,
            label: 'Bottom navigation',
            detail: 'Switch between Home, Lessons, Homework, and Courses any time.',
            x: 50,
            y: 95,
          },
        ],
      },
      steps: [
        {
          text: '**Joining with a link (no account needed):** Tap the lesson link your tutor sent by email or WhatsApp. If your tutor sent an open link, type your name when asked.',
        },
        {
          text: '**Joining from your Kanvise account:** Sign in at Kanvise, open **Home** (or **Lessons**), and tap **Join lesson** once your tutor starts the class.',
        },
        {
          text: 'When your browser asks to use your **Microphone** (and **Camera**), tap **Allow**.',
          detail: 'Your camera always starts **turned off** — you can switch it on inside the room whenever you are ready.',
        },
        {
          text: 'If you arrive a few minutes early, keep the page open — you will enter automatically as soon as your tutor starts the lesson.',
        },
      ],
      tip: 'Opening a link from inside WhatsApp or Instagram on a phone? If audio does not work, tap the menu (**⋯** or share icon) and choose **Open in Chrome** (Android) or **Open in Safari** (iPhone).',
    },
    {
      id: 'quick-checks',
      heading: 'Before your lesson starts (30-second check)',
      text: 'Four tiny habits prevent almost every classroom hitch:',
      steps: [
        {
          text: 'Plug in headphones or earphones if you can — they stop echo immediately.',
        },
        {
          text: 'Close other video calls (like Zoom, FaceTime, or WhatsApp calls) so they do not hold onto your microphone.',
        },
        {
          text: 'Use **Safari** on iPhone/iPad, or **Chrome** / **Edge** on Android, Windows, or Mac.',
        },
        {
          text: 'If you move from your phone to a laptop mid-lesson, open your link on the laptop and tap **Join here instead**.',
        },
      ],
      callout: {
        tone: 'info',
        title: 'Still having trouble hearing or joining?',
        body: 'Open our 60-second **Classroom help** troubleshooter — pick what went wrong (no sound, camera blocked, or link error) for exact steps for your device.',
      },
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'It says my tutor has not started the lesson yet — what should I do?',
          a: 'Stay on that page. You do not need to keep refreshing — as soon as your tutor presses Start lesson, Kanvise brings you straight into the room automatically.',
        },
        {
          q: 'It says "This link was replaced. Ask your tutor for the new one."',
          a: 'Your tutor generated a fresh link for security. Message your tutor and ask them to send the updated link from their lesson page.',
        },
        {
          q: 'Where do I find my homework after class?',
          a: 'If you have a student account, tap the Homework tab at the bottom of your screen to see anything due and upload photos of your working.',
        },
      ],
    },
  ],
  action: { label: 'Open Classroom help', href: '/help/classroom-help' },
  related: ['student-homework', 'classroom-links-and-entry', 'test-your-classroom'],
}
