import type { HelpArticle } from '../schema'

export const sendAPaymentLinkArticle: HelpArticle = {
  slug: 'send-a-payment-link',
  title: 'Send a payment link for a lesson or course',
  summary: 'All three ways to charge in Kanvise, how to preview checkout before sharing, and how to close a link safely.',
  intro: 'Every paid lesson, paid booking link, or paid course in Kanvise generates a clean mobile-first Paystack checkout link you can send on WhatsApp or by email. Once someone pays, Kanvise confirms the order, emails their receipt, and grants access automatically.',
  prerequisites: [
    'You need an **Independent Tutor** or **Agency Admin** account.',
    'Connect your Nigerian bank account first — see [Connect your bank account to get paid](/help/connect-bank-account).',
  ],
  audience: 'teaching',
  collection: 'payments',
  icon: 'money',
  minutes: 3,
  owner: 'Payments & Billing',
  lastVerified: '2026-12-13',
  synonyms: [
    'payment link',
    'charge for lesson',
    'charge for course',
    'send invoice',
    'billing link',
    'whatsapp payment link',
    'close payment link',
    'preview checkout',
    'paid course seats',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'New payment link' },
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'Copy link' },
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'Send by email' },
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'Share on WhatsApp' },
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'Preview' },
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'Close link' },
  ],
  sections: [
    {
      id: 'quick-walkthrough',
      heading: 'Watch the 7-second walkthrough',
      text: 'See how to create and manage payment links from Payments and preview the exact checkout screen your payer opens.',
      media: {
        kind: 'video',
        src: '/help/clips/payment-link-walkthrough.webm',
        poster: '/help/screenshots/v2/payments-overview-full.png',
        alt: 'Short walkthrough video clicking New payment link on Payments, viewing the active Payment links list, and opening the public Paystack checkout preview.',
        width: 1280,
        height: 800,
        durationLabel: '7 sec',
        caption: 'Silent walkthrough: Payments → New payment link → Active links → Public checkout preview.',
      },
    },
    {
      id: 'three-ways-to-charge',
      heading: 'Three ways to charge in Kanvise',
      text: 'Pick whichever matches how you agreed the lesson or course:',
      comparison: {
        caption: 'Choosing the right paid link flow',
        columns: ['Situation', 'What to create'],
        rows: [
          ['You already agreed the date and time of one lesson', '[Lessons](/dashboard/lessons?new=1){external} → **Who picks the time?: I do** → **One lesson** → **Paid**'],
          ['You want the student to pick a free time and pay in one flow', '[Booking links](/dashboard/lessons?view=links){external} → **New booking link** → **Paid** (see [Free & paid booking links](/help/booking-links))'],
          ['You are enrolling students into an ongoing course for one upfront fee', '[Courses](/dashboard/courses?new=1){external} → **New course** → set **Price** and seat limit'],
        ],
      },
    },
    {
      id: 'create-preview-share',
      heading: 'Create, preview, and share your payment link',
      steps: [
        {
          text: 'Open [Payments](/dashboard/payments){external} and click **New payment link** at the top right, then pick **One lesson** or **Course** (or start straight from **Lessons** or **Courses**).',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/payments-overview-full.png',
            alt: 'Full Kanvise Payments page with an orange highlight on the New payment link button at top right.',
            width: 1280,
            height: 800,
            highlights: [
              { x: 84.5, y: 6.1, width: 12.4, height: 5.5, number: 1, label: 'Click New payment link', labelPosition: 'left' },
            ],
          },
        },
        {
          text: 'Switch pricing to **Paid**, select the currency (**NGN**, **USD**, **GBP**, **EUR**, or **CAD**), enter the price, and finish the wizard.',
          detail: 'For a paid course, also set the seat limit so the payment link closes automatically once every seat is taken.',
        },
        {
          text: 'Manage and share every link from the **Payment links** tab (or on the lesson/course page itself) using the **⋯** menu: **Copy link**, **Send by email**, **Share on WhatsApp**, or **Preview**.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/payments-links-full.png',
            alt: 'Full Kanvise Payment links list showing active links for GCSE Maths 1 hour and WAEC Physics Intensive with price, seats left, paid count, and status.',
            width: 1280,
            height: 800,
            caption: 'Track how many people have paid and how many seats remain on every link.',
          },
        },
        {
          text: 'Tap **Preview** before sharing a new link for the first time to confirm what your payer will see on mobile or desktop.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/payments-public-checkout.png',
            alt: 'Public Kanvise mobile-friendly checkout page showing Ada Okafor Tutoring, Maths lesson, listed price, payer details fields, and Pay button.',
            width: 1280,
            height: 800,
            caption: 'Payers see only the exact price you listed — never any extra surcharge or currency conversion line.',
          },
        },
      ],
    },
    {
      id: 'closing-a-link',
      heading: 'Closing a link when you stop taking payments',
      text: 'Open the **⋯** menu on any payment link and click **Close link** to stop new checkouts immediately.',
      callout: {
        tone: 'warning',
        title: 'Safe for people who already paid',
        body: 'Closing a link only stops new payments. Anyone who already paid keeps their lesson or course seat and their email receipt.',
      },
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can a family member pay on behalf of a student?',
          a: 'Yes. On checkout, the payer enters their own name and email for the receipt and enters the student’s name so the right student is enrolled.',
        },
        {
          q: 'Does a student who pays automatically get a Kanvise student account?',
          a: 'Yes, if they do not already have one. Once payment confirms, Kanvise emails a single-use account invitation to the student’s email so they can sign in whenever they are ready.',
        },
      ],
    },
  ],
  related: ['connect-bank-account', 'currencies-fees-and-tracking', 'booking-links'],
}
