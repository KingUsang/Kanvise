import type { HelpArticle } from '../schema'

export const bookingLinksArticle: HelpArticle = {
  slug: 'booking-links',
  title: 'Let students book you with free or paid booking links',
  summary: 'Create shareable booking links where students pick a free slot (and pay via Paystack on paid links) with no account required.',
  intro: 'Stop going back and forth on WhatsApp trying to find a free hour. Share one Kanvise booking link so students pick from your real open slots in their own time zone — and on paid links, pay before locking in the lesson.',
  prerequisites: [
    'Whoever books through a link becomes your student, so only **Admins** create booking links: an **Independent Tutor** for themselves, and an **Agency Admin** for themselves or **any tutor** in the agency. An agency Tutor sees the links made for them and can turn them off.',
    'To create a **Paid** booking link, you need an **Independent Tutor** or **Agency Admin** account with a verified payout bank account under [Payments](/dashboard/payments){external}.',
  ],
  audience: 'teaching',
  collection: 'lessons',
  icon: 'calendar',
  minutes: 4,
  owner: 'Payments & Scheduling',
  lastVerified: '2026-12-14',
  synonyms: [
    'booking link',
    'booking page',
    'self booking',
    'paid booking link',
    'student picks time',
    'who picks the time',
    'who teaches',
    'time slots',
    'agency booking link',
    'slot hold',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/lessons/who-picks.tsx', label: 'The student' },
    { file: 'web/src/components/dashboard/lessons/new-lesson-wizard.tsx', label: 'Who teaches?' },
    { file: 'web/src/components/booking/new-booking-link-sheet.tsx', label: 'Lesson name' },
    { file: 'web/src/components/booking/new-booking-link-sheet.tsx', label: 'Free' },
    { file: 'web/src/components/booking/new-booking-link-sheet.tsx', label: 'Paid' },
    { file: 'web/src/components/dashboard/booking/booking-links.tsx', label: 'New booking link' },
  ],
  sections: [
    {
      id: 'quick-walkthrough',
      heading: 'Watch the 7-second walkthrough',
      text: 'See how to create a free or paid booking link and what the student’s calendar looks like when they open it.',
      media: {
        kind: 'video',
        src: '/help/clips/booking-link-walkthrough.webm',
        poster: '/help/screenshots/v2/booking-links-page.png',
        alt: 'Short walkthrough video clicking New booking link on the Booking links page, filling out the booking link form, and viewing the student-facing calendar.',
        width: 1280,
        height: 800,
        durationLabel: '7 sec',
        caption: 'Silent walkthrough: Booking links → New booking link → What the student sees.',
      },
    },
    {
      id: 'create-step-by-step',
      heading: 'Create a free or paid booking link step by step',
      text: 'You can start from **New booking link** on your [Dashboard](/dashboard){external}, from [Lessons → Booking links](/dashboard/lessons?view=links){external}, or inside **New lesson** by switching **Who picks the time?** to **The student**.',
      steps: [
        {
          text: 'Open [Booking links](/dashboard/lessons?view=links){external} and click **New booking link** at the top right.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/booking-links-page.png',
            alt: 'Full Kanvise Booking links page showing active free and paid booking link cards with Copy link, WhatsApp, Preview, and an orange highlight on New booking link.',
            width: 1280,
            height: 800,
            highlights: [
              { x: 83.2, y: 6.1, width: 13.7, height: 5.5, number: 1, label: 'Click New booking link', labelPosition: 'left' },
            ],
            caption: 'All your active links live under Lessons → Booking links with Copy, WhatsApp, Preview, and hours status.',
          },
        },
        {
          text: 'Fill in the **Lesson name**, pick the **Length** (15 minutes to 4 hours), and choose **Free** or **Paid** (in NGN, USD, GBP, EUR, or CAD).',
          detail: 'Agency Admins also see **Who teaches?** so they can build a free or paid booking link for any tutor in the agency — bookings automatically use that tutor’s free hours and land on their calendar.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/booking-new-student.png',
            alt: 'The New lesson window with The student selected under Who picks the time?, showing Lesson name, Who teaches?, Length presets, Free or Paid toggle, and Create link.',
            width: 1280,
            height: 800,
            caption: 'If you select Paid and have not added a bank account yet, Kanvise lets you add it in place without losing your form.',
          },
        },
        {
          text: 'Click **Create link**, then copy the URL or tap **WhatsApp** to share it with prospective students.',
          detail: 'You do not have to set up availability first — links work right away using starter hours (Monday to Saturday, 9am to 6pm) until you customise them under [Weekly hours & Calendly](/help/availability-and-calendly).',
        },
      ],
    },
    {
      id: 'what-student-sees',
      heading: 'What happens when a student opens your booking link',
      text: 'Students never need a Kanvise account. They see your real free 30-minute start times converted automatically into their local time zone, pick a day and time, and enter their name and email.',
      media: {
        kind: 'image',
        src: '/help/screenshots/v2/booking-public-page.png',
        alt: 'Public Kanvise booking page showing a clean month calendar on the left and available 30-minute time slots on the right for Ada Okafor’s Trial lesson.',
        width: 1280,
        height: 800,
        caption: 'Tap Preview on any booking link card to check this exact screen before sharing it.',
      },
      callout: {
        tone: 'info',
        title: 'How paid booking links hold the chosen time (20 minutes)',
        body: 'When someone picks a slot on a **Paid** booking link and continues to Paystack checkout, Kanvise holds that exact slot for **20 minutes** so nobody else can book it while they pay. Once Paystack confirms payment, the lesson is booked automatically and one confirmation email is sent with their join link, calendar file, receipt reference, and change-or-cancel link. If the 20-minute hold expires before payment finishes, their money is still safe — they pick another free slot from the return page or email.',
      },
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'What happens if I turn a booking link off?',
          a: 'Turning a link off stops new bookings immediately (and closes its payment offer if it was paid). Every lesson already booked through that link stays intact.',
        },
        {
          q: 'Can a student reschedule or cancel a lesson they booked?',
          a: 'Yes. Their confirmation email includes a change-or-cancel link that works right up until your cancellation notice window. Cancelling a paid booking keeps their payment credited so they can choose a new time — no automatic refund is issued.',
        },
        {
          q: 'Why is each email address limited to two upcoming bookings per link?',
          a: 'Kanvise caps each email at two upcoming bookings per booking link at a time to protect tutors from accidental double-bookings or spam.',
        },
      ],
    },
  ],
  related: ['availability-and-calendly', 'schedule-a-lesson', 'send-a-payment-link', 'currencies-fees-and-tracking'],
}
