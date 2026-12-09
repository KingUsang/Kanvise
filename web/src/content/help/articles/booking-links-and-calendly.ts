import type { HelpArticle } from '../schema'

export const bookingLinksAndCalendlyArticle: HelpArticle = {
  slug: 'booking-links-and-calendly',
  title: 'Let students book you with booking links and Calendly',
  summary: 'Set your weekly hours, share free or paid booking links where students pick a time themselves, and keep Calendly in two-way sync.',
  whyThisMatters: 'Back-and-forth WhatsApp messages trying to agree a time waste hours every week. One Kanvise booking link shows your real free slots in the student’s own time zone — and if it is a paid link, collects payment before locking in the lesson.',
  prerequisites: [
    'Anyone who teaches can create free booking links for themselves. Agency Admins can create booking links for any tutor in the agency.',
    'To create a **Paid** booking link, you need an Independent Tutor or agency Admin role with a verified payout bank account under **Payments**.',
    'Connecting **Calendly** is optional — Kanvise booking links work completely on their own.',
  ],
  audience: 'teaching',
  collection: 'lessons',
  icon: 'calendar',
  minutes: 4,
  owner: 'Payments & Scheduling',
  lastVerified: '2026-12-09',
  featured: true,
  synonyms: [
    'booking link',
    'booking page',
    'self booking',
    'paid booking link',
    'student picks time',
    'availability',
    'weekly hours',
    'working hours',
    'calendly',
    'calendly sync',
    'two way sync',
    'busy times',
    'time slots',
    'agency booking link',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/lessons/who-picks.tsx', label: 'The student' },
    { file: 'web/src/components/dashboard/lessons/new-lesson-wizard.tsx', label: 'Who teaches?' },
    { file: 'web/src/components/booking/new-booking-link-sheet.tsx', label: 'Lesson name' },
    { file: 'web/src/components/booking/new-booking-link-sheet.tsx', label: 'Length' },
    { file: 'web/src/components/booking/new-booking-link-sheet.tsx', label: 'Free' },
    { file: 'web/src/components/booking/new-booking-link-sheet.tsx', label: 'Paid' },
    { file: 'web/src/components/dashboard/booking/booking-links.tsx', label: 'New booking link' },
    { file: 'web/src/components/dashboard/settings/calendly-card.tsx', label: 'Connect Calendly' },
    { file: 'web/src/components/dashboard/settings/calendly-card.tsx', label: 'Disconnect Calendly' },
  ],
  sections: [
    {
      id: 'create-booking-link',
      heading: 'Create a free or paid booking link',
      uiPath: 'Lessons → Booking links → New booking link  (or New lesson → The student)',
      text: 'You can make a booking link straight from **Home**, from **Lessons → Booking links**, or inside the **New lesson** window by switching **Who picks the time?** to **The student**.',
      visual: {
        src: '/help/screenshots/new-booking-link-student.png',
        alt: 'New lesson window with The student selected under Who picks the time?, showing Lesson name, Who teaches? tutor selector, Length presets, Free or Paid toggle, and Create link button.',
        width: 480,
        height: 787,
        title: 'Creating a booking link',
        caption: 'Agency Admins also see "Who teaches?" so they can create free or paid booking links for any tutor in the agency.',
        callouts: [
          {
            number: 1,
            label: 'Switch to The student',
            detail: 'Turns the New lesson window into a single-screen booking link builder.',
            x: 72,
            y: 25,
          },
          {
            number: 2,
            label: 'Who teaches? (agencies)',
            detail: 'Agency Admins choose which tutor’s availability and calendar the link uses.',
            x: 50,
            y: 49,
          },
          {
            number: 3,
            label: 'Free or Paid',
            detail: 'Set a price in NGN, USD, GBP, EUR, or CAD so students pay right after picking a time.',
            x: 31,
            y: 72,
          },
        ],
      },
      steps: [
        {
          text: 'Click **New booking link** on **Home** or **Lessons → Booking links** (or click **New lesson** and choose **The student**).',
        },
        {
          text: 'Give it a clear **Lesson name** that the student will recognise, such as "GCSE Maths trial" or "1-hour Chemistry coaching".',
        },
        {
          text: 'If you are an agency Admin, choose **Who teaches?** so bookings land on that tutor’s schedule and use their free hours.',
        },
        {
          text: 'Pick the **Length** (30, 60, 90 minutes, or any custom length between 15 and 240 minutes).',
        },
        {
          text: 'Choose **Free** or **Paid**. For a paid link, pick the currency (**NGN**, **USD**, **GBP**, **EUR**, or **CAD**) and enter the amount.',
          detail: 'If you have not connected a payout bank account yet, Kanvise lets you add it right inside the window without losing your form.',
        },
        {
          text: 'Click **Create link**, then copy the URL or tap **WhatsApp** to share it.',
        },
      ],
    },
    {
      id: 'share-and-manage',
      heading: 'Share, preview, or turn off your links',
      uiPath: 'Lessons → Booking links',
      text: 'All your links live under **Lessons → Booking links**. Each card shows the lesson length, price (if paid), active hours, and quick actions to **Copy link**, share on **WhatsApp**, **Preview** what visitors see, or turn the link off.',
      visual: {
        src: '/help/screenshots/booking-link-card.png',
        alt: 'A Kanvise Booking link card for GCSE Maths 1 hour priced at NGN 8,000, showing Copy link, WhatsApp, Preview, Change hours, and Connect Calendly buttons.',
        width: 616,
        height: 450,
        title: 'Managing your booking link',
        caption: 'Turning a booking link off stops new bookings immediately while leaving lessons that were already booked untouched.',
      },
    },
    {
      id: 'what-student-sees',
      heading: 'What happens when a student opens your link',
      text: 'Students do not need a Kanvise account to book. They see your available 30-minute start times converted automatically into their own local time zone, pick a day and time, and enter their name and email.',
      visual: {
        src: '/help/screenshots/public-booking-page.png',
        alt: 'The public Kanvise booking page showing a monthly calendar on the left and available 30-minute time slots on the right for Ada Okafor’s Trial lesson.',
        width: 960,
        height: 760,
        title: 'The public booking page students see',
        caption: 'Free links confirm immediately. Paid links hold the chosen time for 20 minutes while the payer completes Paystack checkout.',
      },
      callout: {
        tone: 'info',
        title: 'How paid booking links protect the chosen time',
        body: 'When a student picks a slot on a paid booking link and heads to Paystack, Kanvise holds that exact slot for 20 minutes so nobody else can snatch it while they pay. As soon as payment confirms, the lesson is booked automatically and one confirmation email is sent with their join link, calendar file (.ics), receipt reference, and change-or-cancel link. If the 20-minute hold expires before checkout finishes, their payment is still safe — they simply pick another free slot from the return page or email.',
      },
    },
    {
      id: 'set-weekly-hours',
      heading: 'Set your weekly hours and booking rules',
      uiPath: 'Settings → Availability',
      text: 'Booking links work immediately with sensible starter hours (**Monday to Saturday, 9:00 AM to 6:00 PM** in your time zone). Whenever you want to match your real teaching week, adjust your hours once under **Settings → Availability** — every link updates automatically.',
      visual: {
        src: '/help/screenshots/availability-hours.png',
        alt: 'The Set your hours screen showing Connect Calendly at the top, day switches for Monday through Sunday with 09:00 AM to 06:00 PM time windows, Lagos time zone selector, minimum notice dropdown, and More options.',
        width: 616,
        height: 896,
        title: 'Weekly hours and booking rules',
        caption: 'Your existing Kanvise lessons are automatically subtracted from these hours so students can never double-book you.',
      },
      steps: [
        {
          text: 'Open **Settings → Availability** (or click **Change hours** on any booking link card).',
        },
        {
          text: 'Toggle each day on or off and set your teaching windows. Click **+** on a day to add split blocks (for example, 9am–12pm and 3pm–7pm).',
        },
        {
          text: 'Confirm your **time zone** and minimum booking notice (such as **12 hours ahead**), then open **More options** if you want buffer time between lessons, a booking horizon, or a cancellation notice window.',
        },
        {
          text: 'Save your changes.',
          detail: 'Agency Admins can also view and edit weekly hours for any tutor in the agency.',
        },
      ],
    },
    {
      id: 'calendly-sync',
      heading: 'Connect Calendly for two-way sync (optional)',
      uiPath: 'Settings → Availability → Calendly',
      text: 'If you already manage your calendar in Calendly, connect it once under **Settings → Availability**. There is no event type to pick, and students stay on your Kanvise booking page — they never get bounced out to Calendly.',
      steps: [
        {
          text: 'Go to **Settings → Availability** and scroll to the **Calendly** card.',
        },
        {
          text: 'Click **Connect Calendly** and approve the permissions in Calendly.',
        },
        {
          text: 'You will return to Kanvise automatically. From that point on, both calendars stay in step.',
        },
      ],
      callout: {
        tone: 'tip',
        title: 'What syncs both ways with Calendly',
        body: '1) **Hours both ways:** Your default Calendly schedule copies into Kanvise, and saving days, times, or time zone in Kanvise writes back to your default Calendly schedule (date-specific overrides you made in Calendly stay intact). 2) **Busy times:** Your Calendly busy times are removed from your Kanvise booking slots. 3) **Kanvise → Calendly:** Upcoming Kanvise lessons (next 60 days) appear in Calendly, and moved or cancelled lessons update there too without Calendly emailing the student. 4) **Calendly → Kanvise:** Bookings made on your own Calendly link become lessons in Kanvise, and rescheduling or cancelling them in Calendly updates the Kanvise lesson automatically.',
      },
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can a student reschedule or cancel a lesson they booked?',
          a: 'Yes. Their confirmation email includes a change-or-cancel link that works right up until your cancellation notice window. If they cancel a paid booking, their payment stays credited so they can choose a new time — no automatic refund is issued.',
        },
        {
          q: 'Why can a student only book up to two upcoming lessons on a link?',
          a: 'To protect tutors from spam bookings, Kanvise caps each email address at two upcoming bookings per booking link at a time.',
        },
        {
          q: 'Does Kanvise sync with Google Calendar yet?',
          a: 'Not directly yet. Every booking and lesson email includes a standard calendar invite (.ics) you can add to Google Calendar, and Calendly two-way sync is live today.',
        },
        {
          q: 'What if Calendly is on a free plan?',
          a: 'Calendly’s free plan allows up to 5 new Calendly bookings pushed per day from Kanvise; any extra Kanvise lessons wait in a queue and sync as daily quota frees up. Reading your availability and busy times works smoothly even when many visitors open your booking link at once.',
        },
      ],
    },
  ],
  action: { label: 'Open Booking links', href: '/dashboard/lessons?view=links' },
  related: ['get-paid', 'send-a-payment-link', 'schedule-a-lesson'],
}
