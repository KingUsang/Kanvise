/**
 * The help guides at /help. Plain words, short steps, and the button names
 * exactly as they appear in the app. When a label changes there, change it here.
 */
export type HelpAudience = 'teaching' | 'agency' | 'student'

export type HelpSection = {
  heading: string
  text?: string
  steps?: string[]
  tip?: string
}

export type HelpGuide = {
  slug: string
  title: string
  summary: string
  audience: HelpAudience
  icon: 'calendar' | 'camera' | 'money' | 'summary' | 'course' | 'students' | 'team' | 'join'
  minutes: number
  sections: HelpSection[]
  /** A shortcut into the app. */
  action?: { label: string; href: string }
  related: string[]
}

export const SUPPORT_EMAIL = 'hello@kanvise.com'

export const helpGroups: Array<{ id: HelpAudience; title: string; description: string }> = [
  { id: 'teaching', title: 'Teaching', description: 'For tutors working alone or in an agency.' },
  { id: 'agency', title: 'Running an agency', description: 'For owners and admins.' },
  { id: 'student', title: 'For students', description: 'Joining lessons and handing in work.' },
]

export const helpGuides: HelpGuide[] = [
  {
    slug: 'schedule-a-lesson',
    title: 'Schedule a lesson',
    summary: 'Free or paid, at a time you choose or one your student picks.',
    audience: 'teaching',
    icon: 'calendar',
    minutes: 3,
    action: { label: 'Open Lessons', href: '/dashboard/lessons' },
    sections: [
      {
        heading: 'Pick the time yourself',
        text: 'You do not need a course first. A single lesson is enough to start.',
        steps: [
          'Open Lessons and press New lesson.',
          'Choose One lesson. (Choose Part of a course if the lesson belongs to one.)',
          'Pick your student, or add them right there with their first name, last name and email.',
          'Enter the topic and when the lesson starts.',
          'Choose Free or Paid, check the details, then schedule it.',
        ],
        tip: 'A free lesson needs a student. A paid lesson can be made before you know who is paying, because you get a payment link to send.',
      },
      {
        heading: 'How your student gets in',
        text: 'A student with an email address gets an email with a Join lesson button. Without one, open the lesson and send them their personal link with Copy or WhatsApp.',
      },
      {
        heading: 'Let them pick the time',
        text: 'A booking link lets someone choose a time from your hours. They do not need an account.',
        steps: [
          'On your Dashboard, find Booking links and press New link.',
          'Give it a name, such as Trial lesson, and choose how long it lasts.',
          'Press Create link, then send it to your student.',
        ],
        tip: 'Set your own hours in Settings, under Availability, so people only see times that suit you.',
      },
      {
        heading: 'Charge first, pick a time after',
        text: 'When you make a paid single lesson, choose Let them pick after paying. You send one payment link, and the lesson lands on your calendar once they have paid and chosen.',
      },
      {
        heading: 'If you teach in an agency',
        text: 'Your admin schedules single lessons and gives you courses. They appear on your Dashboard on their own.',
      },
    ],
    related: ['test-your-classroom', 'get-paid', 'courses-and-plans'],
  },
  {
    slug: 'test-your-classroom',
    title: 'Test your camera and microphone',
    summary: 'A one-minute check in a private room, before anyone is waiting.',
    audience: 'teaching',
    icon: 'camera',
    minutes: 1,
    action: { label: 'Test classroom', href: '/class/test' },
    sections: [
      {
        heading: 'Run the check',
        steps: [
          'Press Test classroom below. Admins also find it in Settings, under Lessons and classroom.',
          'When your browser asks, choose Allow for the microphone and camera.',
          'Check that you can be heard and seen, then leave the room.',
        ],
        text: 'Nobody else can join the test room and nothing is recorded.',
      },
      {
        heading: 'If the microphone or camera does not work',
        steps: [
          'Look for the camera or lock icon next to the web address and set both to Allow, then reload.',
          'Close other apps that may be using the camera, such as another video call.',
          'Try headphones if your student hears an echo.',
        ],
      },
      {
        heading: 'Good to know',
        text: 'Cameras are off when anyone joins a lesson. Turn yours on when you are ready.',
      },
    ],
    related: ['schedule-a-lesson', 'students-joining'],
  },
  {
    slug: 'get-paid',
    title: 'Get paid',
    summary: 'Add your bank account, then send payment links.',
    audience: 'teaching',
    icon: 'money',
    minutes: 2,
    action: { label: 'Open Payments', href: '/dashboard/payments' },
    sections: [
      {
        heading: 'Add your bank account',
        text: 'Students and parents pay by card. The money goes to your bank.',
        steps: [
          'Open Payments and press Add bank account.',
          'Choose your bank and enter your account number.',
          'Check that the account name shown is yours, then save.',
        ],
        tip: 'Nigerian bank accounts only for now. The name is checked with Paystack so your money goes to the right place.',
      },
      {
        heading: 'Send a payment link',
        steps: [
          'Create a paid lesson or a paid course, or press New payment link on the Payments page.',
          'Set a price in naira, dollars, pounds or euros.',
          'Copy the link, or send it by email or WhatsApp.',
        ],
      },
      {
        heading: 'See who has paid',
        text: 'The Payments page lists what you have received and which links are still waiting. In an agency, only admins see payments.',
      },
    ],
    related: ['schedule-a-lesson', 'courses-and-plans'],
  },
  {
    slug: 'lesson-summaries',
    title: 'Write a lesson summary',
    summary: 'Record what you covered, with Kavi drafting it if you like.',
    audience: 'teaching',
    icon: 'summary',
    minutes: 3,
    action: { label: 'Open Lessons', href: '/dashboard/lessons' },
    sections: [
      {
        heading: 'Write it',
        steps: [
          'After the lesson ends, open it and press Write summary.',
          'Fill in What we covered, What went well and What to work on. Specific examples help most.',
          'Add homework if there is any.',
          'Press Preview to see what your student will see, then Complete.',
        ],
        tip: 'Your student sees the summary only when you press Complete.',
      },
      {
        heading: 'Let Kavi draft it',
        text: 'Kavi can draft a summary from the recording. The lesson must have been recorded, every student must have given consent, and the recording must be at least 5 minutes. Always read the draft before completing it, because Kavi can get things wrong.',
      },
    ],
    related: ['courses-and-plans', 'schedule-a-lesson'],
  },
  {
    slug: 'courses-and-plans',
    title: 'Courses and course plans',
    summary: 'For students you see every week: a plan, homework and progress.',
    audience: 'teaching',
    icon: 'course',
    minutes: 3,
    action: { label: 'Open Courses', href: '/dashboard/courses' },
    sections: [
      {
        heading: 'Do you need a course?',
        text: 'Not for a one-off or a trial: schedule a single lesson instead. Make a course when lessons build on each other.',
      },
      {
        heading: 'Create a course',
        steps: [
          'Open Courses and press New course.',
          'Give it a name, subject and colour.',
          'Add the students.',
          'Choose Free or Paid, then check the details and create it.',
        ],
      },
      {
        heading: 'Use the course page',
        text: 'Each course has its own Course plan, Homework, Quizzes and Resources. Add topics to the plan, then tick them off in your lesson summaries to show progress.',
      },
    ],
    related: ['add-students', 'lesson-summaries'],
  },
  {
    slug: 'add-students',
    title: 'Add or import students',
    summary: 'One at a time, or a whole list from a spreadsheet.',
    audience: 'teaching',
    icon: 'students',
    minutes: 3,
    action: { label: 'Open Students', href: '/dashboard/students' },
    sections: [
      {
        heading: 'Add one student',
        steps: [
          'Open Students and press Add student.',
          'Enter their name and email. The email is optional, but without it you send lesson links yourself.',
          'Press Add student, or Add and add another.',
        ],
      },
      {
        heading: 'Import a list',
        steps: [
          'Press Import a list.',
          'Choose a CSV file, or paste columns copied from Google Sheets or Excel.',
          'Tell Kanvise what each column is, fix any rows with problems, then import.',
        ],
        tip: 'A CSV file can be up to 2 MB and 500 rows. Recording consent is only set for rows where the file says yes.',
      },
    ],
    related: ['schedule-a-lesson', 'courses-and-plans'],
  },
  {
    slug: 'invite-your-team',
    title: 'Add tutors and admins',
    summary: 'Bring your people into the agency.',
    audience: 'agency',
    icon: 'team',
    minutes: 2,
    action: { label: 'Open Tutors', href: '/dashboard/tutors' },
    sections: [
      {
        heading: 'Add a tutor',
        steps: [
          'Open Tutors and press Add tutor.',
          'Enter their email, and choose their courses if you already have some.',
          'They get an invitation by email.',
        ],
        tip: 'Tutors see only the courses you give them.',
      },
      {
        heading: 'Teach as well as run the agency',
        text: 'Use Add me as a tutor. No invitation is sent. You can then switch between Admin and Tutor from the account menu at the bottom of the sidebar.',
      },
      {
        heading: 'Add an admin',
        text: 'Open Team and press Add team member. Admins can manage everything in the agency.',
      },
    ],
    related: ['schedule-a-lesson', 'get-paid'],
  },
  {
    slug: 'students-joining',
    title: 'Join a lesson and hand in homework',
    summary: 'For students: getting into the classroom and sending your work.',
    audience: 'student',
    icon: 'join',
    minutes: 2,
    sections: [
      {
        heading: 'Join your lesson',
        steps: [
          'Press Join lesson in the email you were sent, or open the link your tutor gave you.',
          'When your browser asks, allow your microphone.',
          'Your camera starts off. Turn it on when you are ready.',
        ],
        tip: 'If the link says it does not work or was replaced, ask your tutor for a new one.',
      },
      {
        heading: 'Hand in homework',
        steps: [
          'Sign in and open the homework.',
          'Write your answer, or attach photos or files (up to 10).',
          'Press Hand in.',
        ],
        tip: 'Past the due date? You can often still hand it in. Your tutor will see when it arrived.',
      },
    ],
    related: ['test-your-classroom'],
  },
]

export const findGuide = (slug: string) => helpGuides.find((guide) => guide.slug === slug) ?? null

/** Words anywhere in a guide, for the search box. */
export function searchGuides(query: string) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return helpGuides
  return helpGuides.filter((guide) => {
    const text = [guide.title, guide.summary, ...guide.sections.flatMap((section) => [section.heading, section.text, section.tip, ...(section.steps ?? [])])].join(' ').toLowerCase()
    return words.every((word) => text.includes(word))
  })
}
