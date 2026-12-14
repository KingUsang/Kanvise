import type { HelpArticle } from '../schema'

export const lessonSummariesArticle: HelpArticle = {
  slug: 'lesson-summaries',
  title: 'Write and complete a lesson summary',
  summary: 'Turn what you taught into a clear summary for your student — by hand or drafted with Kavi — and control the exact moment they see it.',
  intro: 'When a lesson ends, it moves to **Awaiting summary** on your Lessons list. Everything you write autosaves privately as a draft — your student sees nothing until you review it and click **Complete**.',
  prerequisites: [
    'The lesson must have ended (status **Awaiting summary**).',
    'To use **Draft with Kavi**, your lesson needs either lesson notes or a consented recording of at least 5 minutes.',
  ],
  audience: 'teaching',
  collection: 'lessons',
  icon: 'summary',
  minutes: 3,
  owner: 'Product & Teaching Ops',
  lastVerified: '2026-12-13',
  synonyms: [
    'lesson summary',
    'summary',
    'feedback',
    'notes',
    'kavi',
    'draft with kavi',
    'ai summary',
    'no summary needed',
    'awaiting summary',
    'report',
    'lesson report',
    'progress report',
    'got it',
    'needs more work',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/lessons/summary/summary-editor-view.tsx', label: 'What we covered' },
    { file: 'web/src/components/dashboard/lessons/summary/summary-editor-view.tsx', label: 'Preview' },
    { file: 'web/src/components/dashboard/lessons/summary/summary-editor-view.tsx', label: 'Complete' },
    { file: 'web/src/components/dashboard/lessons/summary/summary-editor-view.tsx', label: 'No summary needed' },
    { file: 'web/src/components/dashboard/lessons/summary/summary-model.ts', label: 'Got it' },
    { file: 'web/src/components/dashboard/lessons/summary/summary-model.ts', label: 'Needs more work' },
  ],
  sections: [
    {
      id: 'write-and-complete',
      heading: 'Write, preview, and complete a summary step by step',
      text: 'A great summary takes under two minutes: highlight one concrete win and one small area to practise before the next lesson.',
      steps: [
        {
          text: 'Open [Lessons → Awaiting summary](/dashboard/lessons?tab=awaiting_summary){external} and click **Write summary** on the finished lesson.',
        },
        {
          text: 'Under **What we covered**, tick the topics you taught and tap **Got it** or **Needs more work** for each student, then fill in what went well and what to work on next (or click **Draft with Kavi**).',
          detail: 'For group lessons, leave **Same summary for everyone** ticked for shared feedback, or untick it to personalise notes per student. Your private in-lesson notes sit beside the editor as a reference and are never shown to students.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/summary-editor-full.png',
            alt: 'Full Kanvise Lesson summary editor showing What we covered topics with Got it and Needs more work toggles, and Preview and Complete buttons highlighted at top right.',
            width: 1280,
            height: 800,
            highlights: [
              { x: 77.3, y: 5.0, width: 6.9, height: 5.5, number: 1, label: 'Preview first', labelPosition: 'left' },
              { x: 84.8, y: 5.0, width: 8.0, height: 5.5, number: 2, label: 'Share with Complete', labelPosition: 'bottom' },
            ],
            caption: 'Drafts autosave quietly. Nothing is visible to the student until you press Complete.',
          },
        },
        {
          text: 'Click **Preview** to inspect the exact summary card your student will read, then press **Complete**.',
          detail: 'Completing the summary shares it on the student’s lesson page, updates topic mastery on your Course plan, and marks the lesson Complete.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/summary-preview-dialog.png',
            alt: 'The Lesson summary Preview dialog open over the editor showing the exact clean student view before clicking Complete.',
            width: 1280,
            height: 800,
            caption: 'Preview shows the exact layout and wording your student will see.',
          },
        },
      ],
    },
    {
      id: 'no-summary-needed',
      heading: 'When a lesson does not need a summary',
      text: 'For a quick introductory chat or a class that started by mistake, open the **⋯** menu next to **Complete** and click **No summary needed**. Pick a short reason and the lesson clears from your queue without sending anything to the student.',
      callout: {
        tone: 'info',
        title: 'Nobody joined the lesson?',
        body: 'If no student attended, Kanvise offers a quick option on the lesson page to mark it as missed so your attendance records stay clean.',
      },
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can I edit a summary after pressing Complete?',
          a: 'Yes. Reopen the completed lesson, edit the Summary tab, and save — your student sees the updated version.',
        },
        {
          q: 'Why is Draft with Kavi unavailable on a lesson?',
          a: 'Kavi drafts from either your lesson notes or a consented classroom recording of at least 5 minutes. Also check Settings → Kavi if you switched Kavi features off.',
        },
      ],
    },
  ],
  related: ['courses-and-plans', 'test-your-classroom', 'who-can-see-what'],
}
