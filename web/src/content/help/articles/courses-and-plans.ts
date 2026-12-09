import type { HelpArticle } from '../schema'

export const coursesAndPlansArticle: HelpArticle = {
  slug: 'courses-and-plans',
  title: 'Set up courses, course plans, and Starting Check',
  summary: 'Organise ongoing students into a Course with a structured Course plan, homework, quizzes, and shared resources.',
  whyThisMatters: 'When you teach the same student or small group week after week, a Course ties every lesson, homework task, quiz, and topic tick-off together so you always know what you covered last week and what comes next.',
  prerequisites: [
    'Creating or archiving courses requires an **Independent Tutor** or **agency Admin** role.',
    'Agency **Tutors** can teach inside their assigned courses, view the Course plan, and set homework or quizzes.',
  ],
  audience: 'teaching',
  collection: 'courses',
  icon: 'course',
  minutes: 4,
  owner: 'Product & Curriculum',
  lastVerified: '2026-12-09',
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
    'homework tab',
    'quizzes tab',
    'resources tab',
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
      uiPath: 'Dashboard → Courses → Open a course',
      text: 'Think of a Course as the home folder for an ongoing subject or group — like *"Algebra 1 Small Group"* or *"WAEC Chemistry — Ada"*. Every Course has five tabs so nothing gets lost in chat threads.',
      visual: {
        src: '/help/screenshots/course-page-tabs.png',
        alt: 'The Kanvise Course page for Algebra 1 Small Group showing Summary, Course plan, Homework, Quizzes, and Resources tabs, an At a glance card with Students and Tutors counts, and Add buttons for tutors and students.',
        width: 936,
        height: 820,
        title: 'A Course page and its five tabs',
        caption: 'Schedule lessons straight from a course, track topic mastery on the Course plan, and keep homework, quizzes, and worksheets together.',
        callouts: [
          {
            number: 1,
            label: 'Five focused tabs',
            detail: 'Switch between Summary, Course plan, Homework, Quizzes, and Resources.',
            x: 31,
            y: 19,
          },
          {
            number: 2,
            label: 'Course plan prompt',
            detail: 'Build modules and topics so lesson summaries tick them off automatically.',
            x: 24,
            y: 35,
          },
          {
            number: 3,
            label: 'Tutors & Students',
            detail: 'Add or remove students and tutors on this course without leaving the page.',
            x: 78,
            y: 55,
          },
        ],
      },
      comparison: {
        caption: 'What each tab on a Course page does',
        columns: ['Tab', 'What you do here'],
        rows: [
          ['Summary', 'See upcoming lessons, quick counts, course description, enrolled students, assigned tutors, and any paid course link.'],
          ['Course plan', 'Organise modules, topics, and objectives — and see which topics each student has marked as Got it or Needs more work.'],
          ['Homework', 'Set written or photo/file homework for the course, track hand-ins, and mark work.'],
          ['Quizzes', 'Create and send short check-in quizzes to measure understanding.'],
          ['Resources', 'Share worksheets, PDFs, and slides from your Library with everyone enrolled on the course.'],
        ],
      },
    },
    {
      id: 'create-course-and-plan',
      heading: 'Create a course and build its Course plan',
      uiPath: 'Courses → New course → Course plan',
      text: 'You can build a Course plan by hand, paste an existing syllabus, or let Kavi draft a structured module-by-module plan for your subject and level.',
      steps: [
        {
          text: 'Open **Courses** in the sidebar and click **New course**.',
          detail: 'Give the course a clear name, subject, colour, and (optionally) a price and seat limit if students will pay upfront.',
        },
        {
          text: 'Add your **Students** (and, in an agency, assign the **Tutor** who will teach it).',
        },
        {
          text: 'Open the **Course plan** tab and add modules and topics — or generate a starting outline and tweak it to match how you teach.',
          detail: 'Once a Course plan is active, scheduling a lesson for that course lets you link a topic directly, and completing a lesson summary updates progress automatically.',
        },
      ],
    },
    {
      id: 'starting-check',
      heading: 'Use Starting Check to see where a new student stands',
      uiPath: 'Course → Summary → Starting Check',
      text: 'Once a course has an active **Course plan**, the **Starting Check** card appears on the course page. Use it with a new student to run a quick baseline check across your plan’s topics so you know what they already understand and where to focus first.',
      tip: 'New to Kanvise? Your account includes a ready-made sample course so you can click around a Course plan and lesson summary safely. Delete the sample course from its **Actions** menu whenever you are done exploring.',
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Do I have to create a Course before I can teach a student?',
          a: 'No. For trials or one-off lessons, choose One lesson inside New lesson — no course is required. Create a Course when you expect to teach the same student or group over several weeks.',
        },
        {
          q: 'Can I turn a single one-off lesson into a Course later?',
          a: 'Not automatically yet. If a trial student signs up for ongoing lessons, create a new Course for them and schedule their future lessons inside it.',
        },
        {
          q: 'What is the difference between archiving and deleting a course?',
          a: 'Archiving hides a finished course from your active list while keeping all past lessons, summaries, homework, and recordings intact. Deleting is only available for courses with no taught lessons.',
        },
      ],
    },
  ],
  action: { label: 'Open Courses', href: '/dashboard/courses' },
  related: ['schedule-a-lesson', 'lesson-summaries', 'add-students'],
}
