import type { HelpArticle } from '../schema'

export const addStudentsArticle: HelpArticle = {
  slug: 'add-students',
  title: 'Add students, import a list, and manage recording consent',
  summary: 'Add students one by one or import up to 500 at once, decide whether to send account invites, and record classroom recording consent.',
  whyThisMatters: 'Every tutoring business works differently — some students sign in to check homework, while younger students or trial bookings only ever click a link from WhatsApp. Kanvise handles both without forcing extra sign-up hurdles.',
  prerequisites: [
    'Adding, importing, editing, or removing students requires an **Independent Tutor** or **agency Admin** role.',
    'Agency **Tutors** can view students enrolled in their assigned courses.',
  ],
  audience: 'teaching',
  collection: 'people',
  icon: 'students',
  minutes: 3,
  owner: 'Product & Onboarding',
  lastVerified: '2026-12-09',
  synonyms: [
    'add student',
    'add learner',
    'import students',
    'csv import',
    'bulk upload',
    'spreadsheet',
    'resend invite',
    'student invitation',
    'no email student',
    'recording consent',
    'permission to record',
    'export students',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/students/add-student-dialog.tsx', label: 'Add student' },
    { file: 'web/src/components/dashboard/students/add-student-dialog.tsx', label: 'One student' },
    { file: 'web/src/components/dashboard/students/add-student-dialog.tsx', label: 'Import a list' },
  ],
  sections: [
    {
      id: 'with-vs-without-email',
      heading: 'Adding a student with or without an email address',
      text: 'You do not need an email address to add a student to Kanvise. Choose whichever fits how that student attends lessons:',
      comparison: {
        caption: 'Comparing students with an email and students without an email',
        columns: ['With an email address', 'Without an email address'],
        rows: [
          ['Can receive a student account invitation to sign in to Kanvise', 'No account or password needed'],
          ['Receives automatic lesson emails, reminders, and personal join links', 'Joins using the personal link you copy and send on WhatsApp or SMS'],
          ['Can hand in homework, take quizzes, and view summaries in the student app', 'You can add an email address to their profile later whenever they are ready'],
        ],
      },
    },
    {
      id: 'add-one-or-import',
      heading: 'Add one student or import a list (up to 500 rows)',
      uiPath: 'Dashboard → Students → Add student',
      text: 'Bringing an existing roster over from a spreadsheet? Switch to **Import a list** inside the **Add student** dialog to upload a CSV file or paste rows directly — up to **500 students** (or 2 MB) in one go.',
      visual: {
        src: '/help/screenshots/students-list-import.png',
        alt: 'The Kanvise Add student dialog with the Import a list tab selected, showing options to upload a CSV file or paste names and emails in bulk.',
        width: 672,
        height: 579,
        title: 'Adding or importing students',
        caption: 'Import validates emails and phone numbers before saving and flags any duplicates cleanly so your list stays tidy.',
      },
      steps: [
        {
          text: 'Open **Students** in the sidebar and click **Add student**.',
        },
        {
          text: 'Stay on **One student** to enter a single student’s name, optional email, phone number (with country code), and course — or switch to **Import a list** to upload a CSV or paste rows.',
        },
        {
          text: 'Choose whether to send an account invitation email right now, or leave it unticked if you prefer to invite them later.',
          detail: 'Even without an account invite, any student with an email still gets their personal join link whenever you schedule them into a lesson.',
        },
        {
          text: 'Click **Add student** (or confirm the import preview).',
        },
      ],
      tip: 'If a student says they never received their invitation email, open their student profile under **Students**, check the email spelling (you can edit it until they accept), and click **Resend invitation**.',
    },
    {
      id: 'recording-consent',
      heading: 'Recording consent — why a lesson might not record',
      uiPath: 'Students → Open student → Recording consent',
      text: 'If you switch classroom recording on in **Settings → Lessons**, Kanvise protects student privacy strictly: a lesson is **only recorded when every student in that lesson has recording consent recorded**.',
      callout: {
        tone: 'warning',
        title: 'Check consent before class starts',
        body: 'Open any student’s page under **Students** to record or withdraw their recording consent (with a clear timestamp of who recorded it). For open share links on free one-off lessons, if you switch **Record this lesson** on, guests tick a consent box before entering the room.',
      },
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can I add a student without leaving the New lesson window?',
          a: 'Yes. When scheduling a one-off lesson, you can create a new student right inside the Students step and add them immediately.',
        },
        {
          q: 'What happens if I import a CSV that contains a student who is already in Kanvise?',
          a: 'Kanvise detects matching email addresses during import preview so you never end up with duplicate profiles.',
        },
        {
          q: 'Can I remove a student later?',
          a: 'Yes. Open the student’s page and choose Remove from the actions menu. Their past lesson history and records remain safely logged for your account.',
        },
      ],
    },
  ],
  action: { label: 'Open Students', href: '/dashboard/students' },
  related: ['students-joining', 'classroom-links-and-entry', 'courses-and-plans'],
}
