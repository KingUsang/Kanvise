import type { HelpAudience, HelpIconName } from './schema'

export type GettingStartedPath = {
  slug: 'independent-tutor' | 'agency' | 'student'
  audience: HelpAudience
  badge: string
  title: string
  summary: string
  intro: string
  icon: HelpIconName
  steps: Array<{
    title: string
    why: string
    guideSlug: string
    appAction?: { label: string; href: string }
  }>
}

export const gettingStartedPaths: GettingStartedPath[] = [
  {
    slug: 'independent-tutor',
    audience: 'teaching',
    badge: 'Independent Tutor',
    title: 'Start teaching on your own',
    summary: 'Go from a new account to your first scheduled lesson, summary and payout.',
    intro: 'You do not need to set up every feature before your first lesson. Follow these five steps in order and you will be ready to teach and get paid in under fifteen minutes.',
    icon: 'calendar',
    steps: [
      {
        title: 'Add your first student (or skip straight to a lesson)',
        why: 'If you already have a student list, add them now. For a quick trial lesson, you can also add a student inside the New lesson flow.',
        guideSlug: 'add-students',
        appAction: { label: 'Open Students', href: '/dashboard/students' },
      },
      {
        title: 'Schedule your first lesson (or share a booking link)',
        why: 'Pick the time yourself, or let the student choose from your weekly hours with a free or paid booking link.',
        guideSlug: 'schedule-a-lesson',
        appAction: { label: 'Open Lessons', href: '/dashboard/lessons' },
      },
      {
        title: 'Set your weekly hours and optional Calendly sync',
        why: 'Keep your booking links and Calendly calendar in two-way sync so students only see real free slots.',
        guideSlug: 'booking-links-and-calendly',
        appAction: { label: 'Open Booking links', href: '/dashboard/lessons?view=links' },
      },
      {
        title: 'Check your camera and microphone privately',
        why: 'Run a one-minute check in the private test room so you know everything works before anyone is waiting.',
        guideSlug: 'test-your-classroom',
        appAction: { label: 'Test classroom', href: '/class/test' },
      },
      {
        title: 'Write your first lesson summary',
        why: 'Send a clear, structured summary after the lesson — by hand or drafted with Kavi.',
        guideSlug: 'lesson-summaries',
      },
      {
        title: 'Connect your bank account to get paid',
        why: 'Verify your Nigerian bank account once so you can send payment links for lessons and courses.',
        guideSlug: 'get-paid',
        appAction: { label: 'Open Payments', href: '/dashboard/payments' },
      },
    ],
  },
  {
    slug: 'agency',
    audience: 'agency',
    badge: 'Tutoring agency',
    title: 'Set up your tutoring agency',
    summary: 'Invite your tutors and admins, understand permissions, and run your first agency lesson.',
    intro: 'Kanvise separates what admins manage from what tutors teach so your team sees only the courses and students they need. Start here to get your agency running cleanly.',
    icon: 'team',
    steps: [
      {
        title: 'Check who can see what',
        why: 'Know upfront what admins, tutors and students can see — especially payments, private notes and recordings.',
        guideSlug: 'who-can-see-what',
      },
      {
        title: 'Invite your tutors and co-admins',
        why: 'Add tutors to specific courses, or use Add me as a tutor if you teach as well as run the agency.',
        guideSlug: 'invite-your-team',
        appAction: { label: 'Open Tutors', href: '/dashboard/tutors' },
      },
      {
        title: 'Add or import your students',
        why: 'Bring in a spreadsheet of up to 500 students at once or add them one by one.',
        guideSlug: 'add-students',
        appAction: { label: 'Open Students', href: '/dashboard/students' },
      },
      {
        title: 'Create courses and schedule lessons',
        why: 'Assign each course to its tutor and students so lessons, homework and plans stay organised.',
        guideSlug: 'courses-and-plans',
        appAction: { label: 'Open Courses', href: '/dashboard/courses' },
      },
      {
        title: 'Set up agency payouts',
        why: 'Connect the agency bank account on the Payments page. Only admins can view payments or set prices.',
        guideSlug: 'get-paid',
        appAction: { label: 'Open Payments', href: '/dashboard/payments' },
      },
    ],
  },
  {
    slug: 'student',
    audience: 'student',
    badge: 'Student',
    title: 'Get started as a student',
    summary: 'Join your first lesson from a link and hand in homework from your phone or laptop.',
    intro: 'Everything for your lessons lives in your browser — there is nothing to download. Here is how to get into your lesson and keep up with homework.',
    icon: 'join',
    steps: [
      {
        title: 'Join your first lesson',
        why: 'Use the link your tutor sent you or tap Join lesson from your student home screen.',
        guideSlug: 'students-joining',
      },
      {
        title: 'Hand in homework from your phone or laptop',
        why: 'Read your instructions, snap clear photos of your notebook working, and tap Hand in.',
        guideSlug: 'student-homework',
        appAction: { label: 'Open Homework', href: '/dashboard/student/homework' },
      },
      {
        title: 'Check who sees your work and details',
        why: 'Only your tutor and agency admins see your homework and lessons — never other students.',
        guideSlug: 'who-can-see-what',
      },
    ],
  },
]

export const findGettingStartedPath = (slug: string) =>
  gettingStartedPaths.find((item) => item.slug === slug) ?? null
