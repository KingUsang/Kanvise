import type { HelpArticle } from '../schema'

export const coursesAndPlansArticle: HelpArticle = {
  slug: 'courses-and-plans',
  title: 'Create courses, Course plans, and Starting Check',
  summary: 'Organise ongoing students into a Course with five focused tabs, build a structured Course plan, and run Starting Check.',
  intro: 'When you teach the same student or small group week after week, a **Course** keeps every lesson, topic tick-off, homework task, quiz, and worksheet together in one place so you always know what you covered last week and what comes next.',
  prerequisites: [
    'Creating, editing, or archiving courses requires an **Independent Tutor** or **Agency Admin** account.',
    'Agency **Tutors** can teach inside their assigned courses, follow the Course plan, and set homework or quizzes.',
  ],
  audience: 'teaching',
  collection: 'courses',
  icon: 'course',
  minutes: 4,
  owner: 'Product & Curriculum',
  lastVerified: '2026-12-13',
  synonyms: [
    'create course',
    'course plan',
    'syllabus',
    'curriculum',
    'modules',
    'topics',
    'starting check',
    'baseline check',
    'diagnostic',
    'course tabs',
    'archive course',
    'sample course',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/courses/course-page-view.tsx', label: 'Course plan' },
    { file: 'web/src/components/dashboard/courses/course-page-view.tsx', label: 'Homework' },
    { file: 'web/src/components/dashboard/courses/course-page-view.tsx', label: 'Quizzes' },
    { file: 'web/src/components/dashboard/courses/course-page-view.tsx', label: 'Resources' },
    { file: 'web/src/components/dashboard/courses/course-page-view.tsx', label: 'Add students' },
    { file: 'web/src/components/dashboard/courses/course-page-view.tsx', label: 'Add tutors' },
  ],
  sections: [
    {
      id: 'inside-a-course',
      heading: 'What lives inside a Course',
      text: 'Open any subject from [Courses](/dashboard/courses){external} to see its five tabs: **Summary**, **Course plan**, **Homework**, **Quizzes**, and **Resources**.',
      media: {
        kind: 'image',
        src: '/help/screenshots/v2/course-page-full.png',
        alt: 'Full Kanvise Course page for Algebra 1 Small Group showing the left sidebar and the five tabs: Summary, Course plan, Homework, Quizzes, and Resources, plus At a glance counts, Tutor, and Students cards.',
        width: 1280,
        height: 800,
        caption: 'Schedule lessons directly from the Course page, add or remove students and tutors, and jump across all five tabs.',
      },
      comparison: {
        caption: 'What each tab on a Course page does',
        columns: ['Tab', 'What you do here'],
        rows: [
          ['**Summary**', 'See upcoming lessons, quick counts, course description, enrolled students, assigned tutors, and any paid course link.'],
          ['**Course plan**', 'Organise modules, topics, and objectives — and see which topics each student has marked as Got it or Needs more work.'],
          ['**Homework**', 'Set written or photo/file homework for the course, track hand-ins, and mark work.'],
          ['**Quizzes**', 'Create and send short check-in quizzes to measure understanding.'],
          ['**Resources**', 'Share worksheets, PDFs, and slides from your Library with everyone enrolled on the course.'],
        ],
      },
    },
    {
      id: 'build-course-plan',
      heading: 'Create a course and build its Course plan',
      steps: [
        {
          text: 'Open [Courses](/dashboard/courses){external} and click **New course**, give it a name, subject, and colour, and optionally set an upfront price and seat limit.',
        },
        {
          text: 'Add your **Students** (and, in a tutoring agency, assign the **Tutor** who will teach it).',
        },
        {
          text: 'Switch to the **Course plan** tab to add modules and topics by hand — or generate a structured outline and edit it to fit how you teach.',
          detail: 'Once a Course plan is active, scheduling a lesson lets you link a topic directly, and completing a lesson summary updates progress automatically.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/course-plan-full.png',
            alt: 'Full Kanvise Course plan tab showing structured modules and topics for Algebra 1 alongside student progress indicators.',
            width: 1280,
            height: 800,
            caption: 'As you complete lesson summaries, Kanvise ticks off covered topics right here on the Course plan.',
          },
        },
      ],
    },
    {
      id: 'starting-check',
      heading: 'Use Starting Check with new students',
      text: 'Once a course has an active **Course plan**, the **Starting Check** card appears on the course page. Run it with a new student to check where they stand across your plan’s topics so you know what to skip and where to start.',
      callout: {
        tone: 'tip',
        title: 'Exploring Kanvise for the first time?',
        body: 'New accounts include a ready-made **Sample course** so you can click around a Course plan and summary safely. Delete it from the course’s **Actions** menu whenever you are ready.',
      },
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Do I have to create a Course before teaching a trial student?',
          a: 'No. For trials or one-off lessons, choose One lesson inside New lesson — no course is required. Create a Course when you expect ongoing weekly lessons.',
        },
        {
          q: 'What is the difference between archiving and deleting a course?',
          a: 'Archiving hides a finished course from your active list while preserving all past lessons, summaries, homework, and recordings. Deleting is only available for courses with no taught lessons.',
        },
      ],
    },
  ],
  related: ['homework-quizzes-and-resources', 'schedule-a-lesson', 'lesson-summaries'],
}
