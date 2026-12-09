import type { HelpArticle } from '../schema'

export const lessonSummariesArticle: HelpArticle = {
  slug: 'lesson-summaries',
  title: 'Write and complete a lesson summary',
  summary: 'Turn what you taught into a clear record for your student — by hand or with a Kavi draft — and control the exact moment they see it.',
  whyThisMatters: 'A short, honest summary right after class helps students remember what clicked and what to practise next, without forcing you to spend 20 minutes typing up notes after a long teaching evening.',
  prerequisites: [
    'The lesson must have ended (status **Awaiting summary**).',
    'To use **Draft with Kavi**, your lesson needs either lesson notes or a consented recording of at least 5 minutes.',
  ],
  audience: 'teaching',
  collection: 'lessons',
  icon: 'summary',
  minutes: 3,
  owner: 'Product & Teaching Ops',
  lastVerified: '2026-12-09',
  featured: true,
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
    'write report',
    'parent summary',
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
      id: 'how-summaries-work',
      heading: 'Draft privately, share only when you press Complete',
      uiPath: 'Lessons → Awaiting summary → Write summary',
      text: 'As soon as a lesson ends, it moves to **Awaiting summary** on your **Lessons** list and **Home**. Everything you type autosaves quietly as a private draft — your student sees **nothing** until you review it and press **Complete**.',
      visual: {
        src: '/help/screenshots/lesson-summary-editor.png',
        alt: 'The Kanvise Lesson summary editor showing Same summary for everyone, What we covered with Factorising and Graphs topics, Got it and Needs more work toggles per student, and Preview and Complete buttons at the top right.',
        width: 936,
        height: 860,
        title: 'The Lesson summary editor',
        caption: 'Tick the topics you covered, mark how each student got on, preview what they will read, and press Complete only when you are happy with it.',
        callouts: [
          {
            number: 1,
            label: 'What we covered',
            detail: 'Tick covered course topics and mark Got it or Needs more work per student to update course progress.',
            x: 24,
            y: 48,
          },
          {
            number: 2,
            label: 'Preview before sharing',
            detail: 'Check the exact summary card your student will see (your private tutor notes are never shown).',
            x: 73,
            y: 8,
          },
          {
            number: 3,
            label: 'Complete',
            detail: 'Publishes the summary to the student and moves the lesson to Complete.',
            x: 84,
            y: 8,
          },
        ],
      },
    },
    {
      id: 'write-and-complete',
      heading: 'Write and complete a summary step by step',
      uiPath: 'Lesson page → Summary tab',
      text: 'A helpful summary takes under two minutes. Focus on one concrete win and one small next step — for example, *"Factorised monic quadratics confidently without prompts. Next lesson: practise negative factor pairs."* ',
      steps: [
        {
          text: 'Open the lesson from **Home** or **Lessons → Awaiting summary** and click **Write summary**.',
        },
        {
          text: 'Under **What we covered**, tick the topics you taught and tap **Got it** or **Needs more work** for each student.',
          detail: 'If you taught a group, keep **Same summary for everyone** ticked for shared feedback, or untick it to write tailored notes for each student.',
        },
        {
          text: 'Fill in what went well and what to work on next — or click **Draft with Kavi** to generate a starting draft.',
          detail: 'Kavi drafts from a consented recording (at least 5 minutes long) or your lesson notes. Always read and edit Kavi’s wording so it sounds like you.',
        },
        {
          text: 'Click **Preview** to inspect the exact student view, then press **Complete**.',
          detail: 'Completing the summary shares it on the student’s lesson page and marks the lesson complete.',
        },
      ],
      tip: 'Your private in-lesson **Notes** sit alongside the editor as a reference for you, and are never shown to students.',
    },
    {
      id: 'skip-or-missed',
      heading: 'When a lesson does not need a summary',
      uiPath: 'Lesson summary → ⋯ → No summary needed',
      text: 'Not every lesson needs a full write-up — for example, a quick introductory chat, a cancelled class that started by mistake, or a no-show.',
      steps: [
        {
          text: 'Open the lesson summary and click the **⋯** menu at the top right.',
        },
        {
          text: 'Choose **No summary needed** and pick a short reason.',
          detail: 'The lesson clears from your Awaiting summary queue immediately without sending anything to the student.',
        },
      ],
      callout: {
        tone: 'info',
        title: 'What if nobody attended?',
        body: 'If no student joined the classroom, Kanvise lets you mark the lesson as missed directly from the lesson page so your attendance records stay accurate.',
      },
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can I edit a summary after pressing Complete?',
          a: 'Yes. Open the completed lesson, go to its Summary tab, edit your text, and save. Your student sees the updated version on their lesson page.',
        },
        {
          q: 'Why is Draft with Kavi unavailable on one of my lessons?',
          a: 'Kavi only drafts when it has something real to work from: either lesson notes you wrote, or a classroom recording of at least 5 minutes where every student had recording consent on. Also check Settings → Kavi if you turned Kavi features off.',
        },
        {
          q: 'Can an agency Admin see my draft summary before I complete it?',
          a: 'Agency Admins have visibility across their agency’s lessons and summaries to support teaching quality. Students, however, never see a summary until you press Complete.',
        },
      ],
    },
  ],
  action: { label: 'View lessons awaiting summary', href: '/dashboard/lessons?tab=awaiting_summary' },
  related: ['courses-and-plans', 'test-your-classroom', 'who-can-see-what'],
}
