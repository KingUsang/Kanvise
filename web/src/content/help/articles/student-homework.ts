import type { HelpArticle } from '../schema'

export const studentHomeworkArticle: HelpArticle = {
  slug: 'student-homework',
  title: 'View and hand in homework from your phone or laptop',
  summary: 'Find your To do homework, snap clear photos of notebook pages or attach files, hand it in, and read your tutor’s mark and feedback.',
  intro: 'You do not need a scanner app or WhatsApp chats to submit work. Open your homework right inside Kanvise, snap clear photos of your notebook pages (or type your answer), and tap **Hand in**.',
  prerequisites: [
    'You need a **Kanvise student account** (set up from the invitation email your tutor sent you).',
    'Make sure you are connected to the internet when pressing **Hand in**.',
  ],
  audience: 'student',
  collection: 'students',
  icon: 'summary',
  minutes: 2,
  owner: 'Student Experience',
  lastVerified: '2026-12-13',
  synonyms: [
    'homework',
    'hand in',
    'submit homework',
    'assignment',
    'upload photo',
    'take a photo',
    'choose files',
    'redo asked',
    'late homework',
    'past due',
    'marked homework',
    'feedback',
  ],
  uiRefs: [
    { file: 'web/src/components/student/student-homework-list-client.tsx', label: 'To do' },
    { file: 'web/src/components/student/student-homework-detail-client.tsx', label: 'Take a photo' },
    { file: 'web/src/components/student/student-homework-detail-client.tsx', label: 'Choose files' },
    { file: 'web/src/components/student/student-homework-detail-client.tsx', label: 'Hand in' },
    { file: 'web/src/components/student/student-homework-detail-client.tsx', label: 'Redo asked' },
  ],
  sections: [
    {
      id: 'hand-in-steps',
      heading: 'How to hand in homework step by step',
      text: 'Your [Homework](/dashboard/student/homework){external} page has three tabs: **To do** (tasks waiting for you), **Handed in** (waiting for your tutor to mark), and **Marked** (your scores and feedback).',
      steps: [
        {
          text: 'Open **Homework** from the bottom bar (or sidebar on desktop) and tap the task under **To do**.',
        },
        {
          text: 'Read the **Instructions** and tap **Open** or **Download** on any attached worksheet.',
        },
        {
          text: 'Under **Your answer**, type a written answer, tap **Take a photo** to photograph your notebook working, or tap **Choose files** to upload up to **10 images or PDFs** — then tap **Hand in** and confirm.',
          detail: 'The homework moves straight to your **Handed in** tab so you know your tutor received it.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/student-homework-mobile.png',
            alt: 'Kanvise Student Homework screen on a phone showing Instructions, Written answer box, Take a photo and Choose files buttons, and an orange highlight on the Hand in button.',
            width: 390,
            height: 900,
            frame: 'mobile',
            highlights: [
              { x: 68.4, y: 78.0, width: 22.1, height: 4.9, label: 'Tap Hand in', labelPosition: 'left' },
            ],
            caption: 'Place your notebook on a flat surface in good light when taking photos so your tutor can read every line clearly.',
          },
        },
      ],
    },
    {
      id: 'late-and-redo',
      heading: 'Past due dates and "Redo asked"',
      text: 'Even after a due date passes, you can still hand in your work unless your tutor has closed the homework — it simply shows as handed in late so you still get credit for finishing.',
      callout: {
        tone: 'info',
        title: 'What does "Redo asked" mean?',
        body: 'If your tutor marks a task with **Redo asked**, open it to read their feedback note, fix the questions they highlighted, upload your updated photos or answer, and tap **Hand in** again.',
      },
      links: [
        { label: 'Open my Homework in Kanvise', href: '/dashboard/student/homework', external: true },
        { label: 'How to join a lesson', href: '/help/students-joining', variant: 'outline' },
      ],
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can I update my work after pressing Hand in?',
          a: 'Yes — until your tutor marks it or closes the homework, you can open it from Handed in and edit your answer or replace files.',
        },
        {
          q: 'Where do I see my mark and comments?',
          a: 'Once your tutor finishes marking, you receive a notification and the homework moves to your Marked tab with your score and feedback.',
        },
      ],
    },
  ],
  related: ['students-joining', 'homework-quizzes-and-resources'],
}
