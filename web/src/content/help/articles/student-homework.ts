import type { HelpArticle } from '../schema'

export const studentHomeworkArticle: HelpArticle = {
  slug: 'student-homework',
  title: 'View and hand in homework from your phone or laptop',
  summary: 'Find your To do homework, snap clear photos of notebook working or attach files, hand it in, and read your tutor’s mark and feedback.',
  whyThisMatters: 'You do not need to scan documents or hunt for old WhatsApp photos. Take clear pictures of your notebook straight from your phone inside Kanvise and press Hand in.',
  prerequisites: [
    'You need a **Kanvise student account** (from the invitation email your tutor sent you).',
    'Make sure you are connected to the internet when pressing **Hand in**.',
  ],
  audience: 'student',
  collection: 'courses',
  icon: 'summary',
  minutes: 2,
  owner: 'Student Experience',
  lastVerified: '2026-12-09',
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
      heading: 'How to hand in homework',
      uiPath: 'Student app → Homework → To do → Open task',
      text: 'Your homework is organised into three tabs: **To do** (tasks waiting for you), **Handed in** (waiting for your tutor to mark), and **Marked** (your scores and feedback).',
      visual: {
        src: '/help/screenshots/student-homework-handin.png',
        alt: 'Kanvise Student Homework screen on a phone showing Simultaneous equations worksheet, due date countdown, Instructions card, Written answer box, Take a photo and Choose files buttons, and the indigo Hand in button.',
        width: 390,
        height: 920,
        title: 'Handing in homework on a phone',
        caption: 'Type your answer, take photos of handwritten pages, or upload PDFs/images — then tap Hand in and confirm.',
        frame: 'mobile',
        callouts: [
          {
            number: 1,
            label: 'Instructions & due date',
            detail: 'Read your tutor’s instructions and open any attached worksheets first.',
            x: 50,
            y: 33,
          },
          {
            number: 2,
            label: 'Take a photo or Choose files',
            detail: 'Snap clear photos of your notebook straight from your camera or attach up to 10 files.',
            x: 50,
            y: 72,
          },
          {
            number: 3,
            label: 'Hand in',
            detail: 'Tap Hand in and confirm to send your work to your tutor.',
            x: 78,
            y: 79,
          },
        ],
      },
      steps: [
        {
          text: 'Open **Homework** from the bottom bar (or sidebar on desktop) and tap the task under **To do**.',
        },
        {
          text: 'Read the **Instructions** and tap **Open** or **Download** on any worksheet your tutor attached.',
        },
        {
          text: 'Under **Your answer**, type a written answer, tap **Take a photo** to photograph your notebook pages, or tap **Choose files** to upload images or PDFs.',
          detail: 'You can attach up to **10 photos or files** on one homework submission.',
        },
        {
          text: 'Tap **Hand in** and confirm in the pop-up.',
          detail: 'The task moves automatically to your **Handed in** tab so you know your tutor has received it.',
        },
      ],
      tip: 'When photographing handwritten working, place your notebook on a flat surface in good light and hold your phone directly above the page so your tutor can read every line clearly.',
    },
    {
      id: 'late-and-redo',
      heading: 'Past due dates and "Redo asked"',
      text: 'Even if a due date has passed, Kanvise still lets you hand in your work unless your tutor has closed the homework — it simply shows as handed in late so you still get credit for finishing it.',
      callout: {
        tone: 'info',
        title: 'What does "Redo asked" mean?',
        body: 'If your tutor marks your work with **Redo asked**, open the homework to read their feedback note, fix the questions they pointed out, upload your updated photos or answer, and tap **Hand in** again.',
      },
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can I change my homework after pressing Hand in?',
          a: 'Yes, until your tutor marks it or closes the homework, you can open it from Handed in and update your answer or files.',
        },
        {
          q: 'Where do I see my mark and comments?',
          a: 'Once your tutor finishes marking, you get a notification and the homework moves to the Marked tab with your score and written feedback.',
        },
      ],
    },
  ],
  action: { label: 'Open my Homework', href: '/dashboard/student/homework' },
  related: ['students-joining', 'classroom-links-and-entry'],
}
