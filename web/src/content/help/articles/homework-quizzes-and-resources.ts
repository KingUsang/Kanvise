import type { HelpArticle } from '../schema'

export const homeworkQuizzesAndResourcesArticle: HelpArticle = {
  slug: 'homework-quizzes-and-resources',
  title: 'Set homework, send quizzes, and share resources',
  summary: 'Assign homework and mark student photos, send quick quizzes, and keep worksheets organised in your Resources library.',
  intro: 'Everything your students work on between lessons lives under **Work** (**Homework** and **Quizzes**) and **Library** (**Resources**) in your sidebar — and inside each Course page.',
  audience: 'teaching',
  collection: 'courses',
  icon: 'summary',
  minutes: 3,
  owner: 'Product & Curriculum',
  lastVerified: '2026-12-13',
  synonyms: [
    'set homework',
    'mark homework',
    'redo asked',
    'grade homework',
    'create quiz',
    'quizzes',
    'mock quiz',
    'resources',
    'library',
    'worksheets',
    'upload pdf',
    'share files',
    'assignment',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/courses/course-page-view.tsx', label: 'Homework' },
    { file: 'web/src/components/dashboard/courses/course-page-view.tsx', label: 'Quizzes' },
    { file: 'web/src/components/dashboard/courses/course-page-view.tsx', label: 'Resources' },
  ],
  sections: [
    {
      id: 'homework',
      heading: 'Set and mark Homework',
      text: 'Open [Homework](/dashboard/homework){external} (or the **Homework** tab inside any course) to create a task with clear instructions, a due date, optional attached worksheets, and whether students should type an answer, upload notebook photos/files, or both.',
      media: {
        kind: 'image',
        src: '/help/screenshots/v2/work-homework-list.png',
        alt: 'Full Kanvise Homework page showing To mark, Open, and Past due tabs, submission progress per task, and the Set homework button.',
        width: 1280,
        height: 800,
        caption: 'Your To mark queue shows every handed-in submission waiting for feedback.',
      },
      steps: [
        {
          text: 'Click **Set homework**, pick the course (and optionally specific students), add instructions, attach any worksheet from your Library, and set a due date.',
        },
        {
          text: 'When students hand in photos or written answers, open the task from **To mark** to view their files, add a score or written feedback, or choose **Ask to redo** if you want them to try again.',
        },
      ],
      links: [
        { label: 'See what students see when handing in homework', href: '/help/student-homework', variant: 'outline' },
      ],
    },
    {
      id: 'quizzes',
      heading: 'Create and send Quizzes',
      text: 'Open [Quizzes](/dashboard/quizzes){external} (or the **Quizzes** tab on a course) to draft short check-in quizzes, send them to students, and review scores and answers as they come in.',
      media: {
        kind: 'image',
        src: '/help/screenshots/v2/work-quiz-page.png',
        alt: 'Full Kanvise Quiz detail page showing questions, student submission results, and score summary.',
        width: 1280,
        height: 800,
        caption: 'Quizzes stay drafts while you edit them and only appear to students once you send them.',
      },
    },
    {
      id: 'resources',
      heading: 'Organise worksheets in your Resources library',
      text: 'Upload PDFs, past papers, or slides once under [Resources](/dashboard/resources){external}, then share any file across one or more courses without uploading it again.',
      media: {
        kind: 'image',
        src: '/help/screenshots/v2/resources-library-full.png',
        alt: 'Full Kanvise Resources library page showing uploaded worksheets and slides with course sharing controls.',
        width: 1280,
        height: 800,
        caption: 'Files shared to a course appear immediately under that course’s Resources tab for every enrolled student.',
      },
    },
  ],
  related: ['courses-and-plans', 'student-homework', 'lesson-summaries'],
}
