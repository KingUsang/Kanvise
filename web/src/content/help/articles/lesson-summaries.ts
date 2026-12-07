import type { HelpArticle } from '../schema'

/**
 * Stage 2 Sample Article — Independent Tutor (and Agency Tutors)
 * Tone, visual walkthrough, and structure showcase for teaching workflows.
 */
export const lessonSummariesArticle: HelpArticle = {
  slug: 'lesson-summaries',
  title: 'Write a lesson summary (and draft one with Kavi)',
  summary: 'Send clear feedback after a lesson — written by you or drafted from your recording or notes.',
  whyThisMatters: 'A good lesson summary gives your student a clear record of what clicked, what still needs practice, and what comes next — without you rewriting the same recap in WhatsApp after every lesson.',
  audience: 'teaching',
  collection: 'lessons',
  icon: 'summary',
  minutes: 3,
  owner: 'Kanvise Product Team',
  lastVerified: '2026-12-07',
  featured: true,
  synonyms: [
    'summary',
    'lesson summary',
    'report',
    'feedback',
    'recap',
    'kavi',
    'ai',
    'draft',
    'complete',
    'what we covered',
    'what went well',
    'what to work on',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/lessons/summary/summary-editor-view.tsx', label: 'Preview' },
    { file: 'web/src/components/dashboard/lessons/summary/summary-editor-view.tsx', label: 'Complete' },
    { file: 'web/src/components/dashboard/lessons/summary/kavi-summary-card.tsx', label: 'Draft with Kavi' },
  ],
  action: { label: 'Open Lessons', href: '/dashboard/lessons' },
  sections: [
    {
      id: 'how-it-works',
      heading: 'How a lesson summary works',
      text: 'Every lesson summary starts as a private draft that saves as you type. Your student cannot see a word of it until you press Complete, so you can jot rough ideas straight after a lesson and polish them later.',
      visual: {
        kind: 'summary-complete-flow',
        title: 'From draft to completed lesson summary',
        caption: 'Only completed summaries are shared with your student. Your private lesson notes stay visible to staff only.',
        callouts: [
          { number: 1, label: 'Topics covered', detail: 'Objectives you ticked during the lesson appear here automatically. Mark each one Got it or Needs more work.' },
          { number: 2, label: 'Draft with Kavi (optional)', detail: 'Let Kavi pull a first draft from a 5+ minute consented recording or from your lesson notes.' },
          { number: 3, label: 'Preview, then Complete', detail: 'Check the exact student view before pressing Complete to publish it.' },
        ],
      },
    },
    {
      id: 'write-a-summary',
      heading: 'Write and complete a summary',
      text: 'Specific examples help students far more than general praise. For example, "Solved two-step equations reliably once we isolated x first" beats "Good work today."',
      steps: [
        {
          text: 'After the lesson ends, press **Write lesson summary** on the ended screen — or open the lesson from **Lessons** and press **Write summary**.',
          detail: 'Lessons waiting for a summary also appear in **Needs attention** on your Dashboard.',
        },
        {
          text: 'Check **What we covered**. Tick any extra topics from the course plan, or add something new if you went off-plan.',
          detail: 'Marking a topic **Got it** or **Needs more work** updates the course plan automatically.',
        },
        {
          text: 'Fill in **What went well** and **What to work on**.',
          detail: 'Two or three concrete sentences in each box is plenty.',
        },
        {
          text: 'Add homework right there if you want to follow up on what you just taught.',
        },
        {
          text: 'Press **Preview** to see the exact page your student will receive, then press **Complete**.',
          detail: 'You must be online to press Complete. Draft edits save on your device if your connection drops.',
        },
      ],
      tip: 'Need to skip a summary for a trial lesson or a lesson cut short? Choose No summary needed on the lesson instead of leaving it sitting in Needs attention.',
    },
    {
      id: 'draft-with-kavi',
      heading: 'Let Kavi write the first draft',
      text: 'If you teach back-to-back lessons, Kavi can turn what happened into a clean first draft so you only have to review and tweak it.',
      comparison: {
        caption: 'When Draft with Kavi is available',
        columns: ['Source', 'What is needed'],
        rows: [
          ['Lesson recording', 'Recording was turned on, every student in the lesson had recording consent, and the recording is at least 5 minutes long.'],
          ['Lesson notes', 'At least 20 characters written in your private Lesson notes (during or after the lesson).'],
        ],
      },
      steps: [
        {
          text: 'Open the summary editor and press **Draft with Kavi**.',
        },
        {
          text: 'Read every line carefully and edit anything that does not sound like you.',
          detail: 'Kavi drafts in the writing style you chose under **Settings → Kavi** (Detailed, Structured, or Concise).',
        },
        {
          text: 'Press **Complete** only once you are happy with the final wording.',
        },
      ],
      callout: {
        tone: 'warning',
        title: 'Always read Kavi drafts before completing',
        body: 'Kavi can mishear technical terms or miss nuance from a student. Nothing is ever sent to a student until you press Complete.',
      },
    },
    {
      id: 'common-questions',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can my student see my private Lesson notes?',
          a: 'Never. Lesson notes stay staff-only (you, and your agency admins if you teach in an agency). Students only see the completed Lesson summary.',
        },
        {
          q: 'Why is Draft with Kavi unavailable on my lesson?',
          a: 'Check two things: either the recording was under 5 minutes (or a student lacked recording consent), or your Lesson notes have fewer than 20 characters. Writing a few bullet points in Lesson notes unlocks Kavi drafting right away.',
        },
        {
          q: 'Can I edit a summary after I press Complete?',
          a: 'Yes. Open the lesson again, make your edit, and save. Your student will see the updated summary on their past lesson page.',
        },
      ],
    },
  ],
  related: ['who-can-see-what', 'courses-and-plans', 'schedule-a-lesson'],
}
