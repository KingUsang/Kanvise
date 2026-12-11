import type { HelpArticle } from '../schema'

export const scheduleALessonArticle: HelpArticle = {
  slug: 'schedule-a-lesson',
  title: 'Schedule a lesson or repeating series',
  summary: 'Book a single lesson, start one right now, or schedule recurring course lessons — all from one New lesson window.',
  whyThisMatters: 'Whether you are running a one-off trial or teaching a student every Tuesday at 4pm, Kanvise puts scheduling, booking links, and clash checks in one place so nothing slips through the cracks.',
  prerequisites: [
    'To schedule a single lesson with no course, or to put a price on a lesson, you need an Independent Tutor or agency Admin account.',
    'Agency Tutors schedule lessons inside the courses they are assigned to.',
  ],
  audience: 'teaching',
  collection: 'lessons',
  icon: 'calendar',
  minutes: 3,
  owner: 'Product & Teaching Ops',
  lastVerified: '2026-12-09',
  featured: true,
  synonyms: [
    'book a lesson',
    'create class',
    'new lesson',
    'recurring lesson',
    'repeating class',
    'one-off lesson',
    'trial lesson',
    'start lesson now',
    'calendar clash',
    'double booking',
    'schedule live class',
    'schedule session',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/lessons/new-lesson-wizard.tsx', label: 'New lesson' },
    { file: 'web/src/components/dashboard/lessons/who-picks.tsx', label: 'Who picks the time?' },
    { file: 'web/src/components/dashboard/lessons/who-picks.tsx', label: 'I do' },
    { file: 'web/src/components/dashboard/lessons/who-picks.tsx', label: 'The student' },
    { file: 'web/src/components/dashboard/lessons/lesson-wizard-steps.tsx', label: 'One lesson' },
    { file: 'web/src/components/dashboard/lessons/lesson-wizard-steps.tsx', label: 'Part of a course' },
  ],
  sections: [
    {
      id: 'who-picks',
      heading: 'Start with "Who picks the time?"',
      uiPath: 'Lessons → New lesson',
      text: 'Opening **New lesson** from your dashboard, Lessons page, or Calendar starts with one question: **Who picks the time?** Choose **I do** when you already agreed a date and time with the student. Choose **The student** when you want to send a booking link and let them pick from your free hours.',
      visual: {
        src: '/help/screenshots/new-lesson-who-picks.png',
        alt: 'The Kanvise New lesson window showing Who picks the time? with I do and The student options, followed by One lesson and Part of a course cards, Lesson topic, and Pick a time or Now.',
        width: 480,
        height: 860,
        title: 'The New lesson window',
        caption: 'One window handles scheduled lessons, instant lessons, recurring course series, and student booking links.',
        callouts: [
          {
            number: 1,
            label: 'Who picks the time?',
            detail: 'Leave on "I do" to set the time yourself, or switch to "The student" to create a shareable booking link.',
            x: 50,
            y: 23,
          },
          {
            number: 2,
            label: 'One lesson vs Part of a course',
            detail: 'Use One lesson for trials or drop-ins; use Part of a course to connect the lesson to a Course plan and homework.',
            x: 50,
            y: 40,
          },
          {
            number: 3,
            label: 'Pick a time or Now',
            detail: 'Set a future start and end time, or tap Now to open a classroom immediately.',
            x: 50,
            y: 67,
          },
        ],
      },
    },
    {
      id: 'one-off-vs-course',
      heading: 'Choose One lesson or Part of a course',
      text: 'Picking the right option keeps your dashboard tidy and decides whether the lesson tracks against a syllabus.',
      comparison: {
        caption: 'Comparing One lesson and Part of a course',
        columns: ['One lesson', 'Part of a course'],
        rows: [
          ['Best for trials, revision drop-ins, or ad-hoc requests', 'Best for ongoing weekly tutoring with a syllabus'],
          ['No course needed — you can even skip adding a student to get an open share link', 'Links to a Course plan topic, homework, quizzes, and shared resources'],
          ['Starts at a set time or immediately with Now', 'Supports repeating weekly series (up to 52 occurrences)'],
          ['Can be free or paid (if you have a bank account connected)', 'Free per lesson; paid courses are priced on the course itself'],
        ],
      },
    },
    {
      id: 'schedule-steps',
      heading: 'Schedule a lesson step by step',
      uiPath: 'Lessons → New lesson → I do',
      text: 'Every time is saved in your chosen time zone and shown to each student in theirs automatically.',
      steps: [
        {
          text: 'Open **Lessons** or **Calendar** and click **New lesson**.',
          detail: 'You can also click any empty slot on the Calendar to prefill that date and start time.',
        },
        {
          text: 'Keep **Who picks the time?** on **I do**, then choose **One lesson** or **Part of a course**.',
          detail: 'If you open New lesson from inside a course page, that course is already locked in for you.',
        },
        {
          text: 'Enter the **Lesson topic**, choose **Pick a time** or **Now**, and set the start and end time.',
          detail: 'Lesson length can be anywhere from 15 minutes to 4 hours. For a course lesson, you can pick a topic directly from your Course plan and turn on a weekly repeat.',
        },
        {
          text: 'Choose **Free** or **Paid** (for Independent Tutors and agency Admins), then select the students.',
          detail: 'Adding a student while scheduling a lesson does not force them to create an account — their lesson email includes a personal join link that opens straight into the classroom.',
        },
        {
          text: 'Check the **Review** screen and click **Schedule lesson** (or **Create and get link** for a paid lesson).',
          detail: 'If a time clashes with another lesson for you or a student, Kanvise shows a clear warning without blocking you if the overlap is intentional.',
        },
      ],
      tip: 'Need to run a quick free trial with someone whose email you do not have yet? Choose **One lesson**, leave the student list empty, and click **Skip**. Kanvise creates one open link you can paste into WhatsApp — the student just types their name to join.',
    },
    {
      id: 'what-happens-next',
      heading: 'What happens after you schedule',
      text: 'The lesson appears immediately on your **Home**, **Lessons**, and **Calendar** views, and in the student’s upcoming list if they have an account.',
      callout: {
        tone: 'info',
        title: 'Emails and calendar invites',
        body: 'Students with an email address receive a booking email with a calendar file (.ics) and their personal join link. If you connected Calendly under Settings → Availability, the lesson is synced to Calendly automatically without Calendly emailing the student.',
      },
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can I reschedule or cancel one lesson in a repeating series?',
          a: 'Yes. Open the lesson page and click Reschedule or Cancel. Kanvise lets you update just that one lesson or every remaining lesson in the series.',
        },
        {
          q: 'What if I am an agency Admin scheduling for one of my tutors?',
          a: 'Agency Admins see a tutor picker in the wizard. Once scheduled, the lesson appears on that tutor’s dashboard and they receive a clear notification for that lesson. If nobody on your team teaches yet, the wizard offers Add me as a tutor and Add tutor so you can choose who teaches it.',
        },
        {
          q: 'Does Kanvise stop me from double-booking by accident?',
          a: 'Kanvise checks both the tutor’s and students’ schedules as soon as you pick a time and displays any clashes before you confirm, so you can adjust the time before sending invites.',
        },
      ],
    },
  ],
  action: { label: 'Schedule a lesson', href: '/dashboard/lessons?new=1' },
  related: ['booking-links-and-calendly', 'classroom-links-and-entry', 'courses-and-plans'],
}
