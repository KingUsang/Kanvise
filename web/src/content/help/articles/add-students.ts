import type { HelpArticle } from '../schema'

export const addStudentsArticle: HelpArticle = {
  slug: 'add-students',
  title: 'Add students, import a list, and manage recording consent',
  summary: 'Every way to add students in Kanvise — one by one, bulk CSV/spreadsheet import (up to 500), inside New lesson, or automatically via booking links.',
  intro: 'Whether you are bringing over 120 students from a spreadsheet or adding one trial student five minutes before class, Kanvise supports both students who sign in and students who only ever click a WhatsApp join link.',
  prerequisites: [
    'Adding, importing, editing, or removing students requires an **Independent Tutor** or **Agency Admin** account.',
    'Agency **Tutors** can view students enrolled on their assigned courses.',
  ],
  audience: 'teaching',
  collection: 'people',
  icon: 'students',
  minutes: 4,
  owner: 'Product & Onboarding',
  lastVerified: '2026-12-12',
  synonyms: [
    'add student',
    'add learner',
    'import students',
    'csv import',
    'bulk upload',
    'spreadsheet',
    'excel',
    'google sheets',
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
    { file: 'web/src/components/dashboard/students/import-students-panel.tsx', label: 'Paste a list' },
  ],
  sections: [
    {
      id: 'quick-walkthrough',
      heading: 'Watch the 7-second walkthrough',
      text: 'See how to open Students, add an individual student, or switch straight to Import a list.',
      media: {
        kind: 'video',
        src: '/help/clips/add-student-walkthrough.webm',
        poster: '/help/screenshots/v2/tour-students.png',
        alt: 'Short walkthrough video moving from Dashboard to Students in the sidebar, clicking Add student, viewing One student, and switching to Import a list.',
        width: 1280,
        height: 800,
        durationLabel: '7 sec',
        caption: 'Silent walkthrough: Dashboard → Students → Add student → One student & Import a list.',
      },
    },
    {
      id: 'all-ways-to-add',
      heading: 'Four ways students get added to Kanvise',
      text: 'You do not always have to open the Students page first — use whichever path matches what you are doing right now:',
      comparison: {
        caption: 'All four ways to add students in Kanvise',
        columns: ['Method', 'Best when…'],
        rows: [
          ['**Students → Add student → One student**', 'You are adding a single new student (with or without an email address) and optionally placing them on a course.'],
          ['**Students → Add student → Import a list**', 'You already have a roster in Excel, Google Sheets, or a CSV file (up to 500 students at once).'],
          ['**Inside New lesson → New student**', 'You are scheduling a one-off lesson and want to add the student right there without leaving the wizard.'],
          ['**Booking links & Payment links**', 'A student books a free or paid slot on your link — Kanvise creates their student profile automatically.'],
        ],
      },
    },
    {
      id: 'add-one-student',
      heading: 'Method 1: Add one student step by step',
      text: 'Adding a student takes less than 30 seconds. An email address is optional — students without an email can still attend every lesson using their personal WhatsApp link.',
      steps: [
        {
          text: 'From your [Dashboard](/dashboard){external}, click **Students** under **People** in the left sidebar.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/tour-home.png',
            alt: 'Full Kanvise Dashboard with an orange highlight box pointing to Students under People in the left sidebar.',
            width: 1280,
            height: 800,
            highlights: [
              { x: 0.6, y: 52.1, width: 19.3, height: 5.5, number: 1, label: 'Click Students', labelPosition: 'right' },
            ],
          },
        },
        {
          text: 'On the [Students](/dashboard/students){external} page, click **Add student** at the top right.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/tour-students.png',
            alt: 'Full Kanvise Students page with an orange highlight box pointing to the Add student button at top right.',
            width: 1280,
            height: 800,
            highlights: [
              { x: 85.7, y: 5.0, width: 11.1, height: 5.5, number: 2, label: 'Click Add student', labelPosition: 'left' },
            ],
          },
        },
        {
          text: 'Stay on **One student**, fill in their name (plus optional email, phone number with country code, and course), decide whether to send an account invite now, and click **Add student**.',
          detail: 'If you leave the invite unticked, they can still join lessons via email or WhatsApp links, and you can send an account invite later from their profile.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/students-step3-one.png',
            alt: 'The Add student dialog on the One student tab showing name, email, phone, timezone, course selection, and Add student button.',
            width: 1280,
            height: 800,
            caption: 'Students with an email can sign in to view lessons, hand in homework, and read completed summaries.',
          },
        },
      ],
    },
    {
      id: 'import-a-list',
      heading: 'Method 2: Import a list (up to 500 students at once)',
      text: 'Moving from spreadsheets or another platform? Switch to **Import a list** inside the **Add student** dialog to upload a CSV file (up to **2 MB** and **500 rows**) or copy-paste columns straight from Excel or Google Sheets.',
      media: {
        kind: 'image',
        src: '/help/screenshots/v2/students-step4-import.png',
        alt: 'The Add student dialog on the Import a list tab showing Download the template, CSV drag-and-drop upload area, and Paste a list box.',
        width: 1280,
        height: 800,
        caption: 'Download the starter CSV template, drop your own file, or paste directly from Google Sheets or Excel.',
      },
      steps: [
        {
          text: 'Click **Add student** on [Students](/dashboard/students){external}, then switch to the **Import a list** tab.',
        },
        {
          text: 'Upload your CSV file (or click **Download the template** first if you want ready-made headers) — or copy your rows from Excel/Google Sheets and paste them into **Paste a list**.',
        },
        {
          text: 'Match any unrecognised column headers and review the **Check** summary.',
          detail: 'Kanvise automatically flags rows with typos and skips emails that are already in your account so you never create duplicates.',
        },
        {
          text: 'Choose whether to enrol imported students into a course and whether to email invites, then run the import.',
        },
      ],
    },
    {
      id: 'recording-consent',
      heading: 'Recording consent — why a lesson might not record',
      text: 'Even when classroom recording is switched on in [Settings → Lessons](/dashboard/settings?section=lessons){external}, Kanvise protects student privacy strictly: **a lesson is only recorded when every student in that lesson has recording consent recorded**.',
      steps: [
        {
          text: 'Open [Students](/dashboard/students){external} and click the student’s name to open their profile.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/students-step5-profile.png',
            alt: 'Full Kanvise Student profile page for Casey Davis showing courses, next lesson, invite status, and the Recording consent card.',
            width: 1280,
            height: 800,
            caption: 'Each student’s profile tracks their courses, notes, invite status, and recording consent.',
          },
        },
        {
          text: 'In the **Recording** section on their profile, click **Record consent** and confirm.',
          detail: 'Kanvise logs who recorded consent and the exact timestamp. You can withdraw consent at any time from the same card.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/students-recording-confirm.png',
            alt: 'The Record consent confirmation dialog open over a student profile confirming permission to record lessons.',
            width: 1280,
            height: 800,
            caption: 'Lessons with an open share link handle consent automatically by asking the guest to tick a consent box before entering.',
          },
        },
      ],
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'A student says they never received their invitation email — what should I do?',
          a: 'Open their profile under Students, check the spelling of their email address (you can edit it until they accept), and click Resend invitation.',
        },
        {
          q: 'Can I add a student without an email address and add their email later?',
          a: 'Yes. Open their profile any time, click Edit, add their email address, and choose whether to send them an account invitation.',
        },
        {
          q: 'Can I remove a student later without losing past lesson records?',
          a: 'Yes. Open the student’s profile and choose Remove from the actions menu. Past lessons and summaries stay safely logged in your account history.',
        },
      ],
    },
  ],
  related: ['invite-your-team', 'who-can-see-what', 'understanding-kanvise', 'starter-guide-tutor'],
}
