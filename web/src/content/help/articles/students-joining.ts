import type { HelpArticle } from '../schema'

export const studentsJoiningArticle: HelpArticle = {
  slug: 'students-joining',
  title: 'How students join a lesson',
  summary: 'A short, plain-English guide you can send straight to a student on WhatsApp — covers joining by link or from Student Home on phone or laptop.',
  intro: 'You do not need to download an app — Kanvise lessons open straight inside **Safari**, **Chrome**, or **Edge** on your phone, tablet, or laptop. Here is how to join in under a minute.',
  audience: 'student',
  collection: 'students',
  icon: 'join',
  minutes: 2,
  owner: 'Student Experience',
  lastVerified: '2026-12-13',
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
      heading: 'Join from your link or from Student Home',
      text: 'Depending on how your tutor invited you, join using whichever option matches what you have:',
      steps: [
        {
          text: '**Joining with a link (no account needed):** Tap the lesson link your tutor sent by email or WhatsApp. If it is an open link, type your name when asked.',
        },
        {
          text: '**Joining from your Kanvise account:** Sign in to Kanvise, open **Home** (or **Lessons**), and tap **Join lesson** as soon as the lesson shows **Live**.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/student-home-live-mobile.png',
            alt: 'Kanvise Student Home on a phone showing the Next lesson card for Factorising marked Live with an orange highlight on the white Join lesson button.',
            width: 390,
            height: 780,
            frame: 'mobile',
            highlights: [
              { x: 9.2, y: 42.5, width: 28.3, height: 5.6, label: 'Tap Join lesson', labelPosition: 'right' },
            ],
            caption: 'As soon as your tutor starts the lesson, the Join lesson button appears on Student Home.',
          },
        },
        {
          text: 'When your browser asks to use your **Microphone** (and **Camera**), tap **Allow**.',
          detail: 'Your camera always starts turned off — you can switch it on inside the classroom whenever you are ready.',
        },
        {
          text: 'If you arrive early, keep the tab open — Kanvise brings you straight into class automatically as soon as your tutor starts.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/help-classroom-waiting.png',
            alt: 'Kanvise student pre-start screen showing Michael hasn’t started yet and Checking every few seconds.',
            width: 1100,
            height: 720,
            caption: 'No need to keep refreshing — stay on this screen until your tutor starts.',
          },
        },
      ],
    },
    {
      id: 'phone-browser-tip',
      heading: 'Opening a link from WhatsApp on your phone',
      text: 'If you tapped a link inside WhatsApp or Instagram and audio does not work, open the link in your full phone browser (**Safari** on iPhone/iPad, or **Chrome** on Android) and allow Microphone & Camera.',
      media: {
        kind: 'image',
        src: '/help/screenshots/v2/help-iphone-safari-steps.png',
        alt: 'Visual guide showing Step 1 Open in Safari from WhatsApp and Step 2 allowing Microphone and Camera under Website Settings.',
        width: 980,
        height: 390,
        caption: 'Using Safari (iPhone/iPad) or Chrome (Android) directly prevents almost all mobile audio issues.',
      },
      links: [
        { label: 'Stuck on sound or camera? Open Classroom help', href: '/help/classroom-help' },
        { label: 'How to hand in homework', href: '/help/student-homework', variant: 'outline' },
      ],
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can I switch from my phone to a laptop during a lesson?',
          a: 'Yes. Open your same lesson link on the laptop and tap Join here instead — Kanvise moves you cleanly to the laptop.',
        },
        {
          q: 'It says "This link was replaced. Ask your tutor for the new one."',
          a: 'Your tutor generated a fresh link for security. Message your tutor and ask them to send your updated link.',
        },
      ],
    },
  ],
  related: ['student-homework', 'classroom-links-and-entry', 'test-your-classroom'],
}
