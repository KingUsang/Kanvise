import type { HelpArticle } from '../schema'

export const sendAPaymentLinkArticle: HelpArticle = {
  slug: 'send-a-payment-link',
  title: 'Send a payment link for a lesson or course',
  summary: 'Charge for a scheduled lesson, a paid booking link, or a course with seats — and share the link by WhatsApp, email, or copy-paste.',
  whyThisMatters: 'Every paid offer in Kanvise gets a clean, mobile-friendly checkout page you can send in seconds. When someone pays, Kanvise confirms the order, sends their receipt, and enrols them automatically.',
  prerequisites: [
    'You need an **Independent Tutor** or **agency Admin** role.',
    'Add your payout bank account under **Payments** first (or add it in place when you choose **Paid**).',
  ],
  audience: 'teaching',
  collection: 'money-and-privacy',
  icon: 'money',
  minutes: 3,
  owner: 'Payments & Billing',
  lastVerified: '2026-12-09',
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
      id: 'three-ways-to-charge',
      heading: 'Three ways to charge in Kanvise',
      text: 'Pick whichever matches how you agreed the teaching with the student:',
      comparison: {
        caption: 'Choosing the right paid link',
        columns: ['Situation', 'What to create'],
        rows: [
          ['You already agreed the date and time of one lesson', 'New lesson → Who picks the time: I do → One lesson → Paid'],
          ['You want the student to pick a free time and pay in one flow', 'New lesson → Who picks the time: The student → Paid (a paid booking link)'],
          ['You are enrolling students into an ongoing course for one upfront fee', 'New course → set Price and number of seats'],
        ],
      },
    },
    {
      id: 'create-and-share',
      heading: 'Create and share a payment link',
      uiPath: 'Payments → New payment link  (or inside Lessons / Courses)',
      text: 'Every payment link you create appears both on the lesson or course page itself and in the **Payment links** tab under **Payments**.',
      visual: {
        src: '/help/screenshots/payments-links.png',
        alt: 'The Kanvise Payment links list showing New payment link button and active links for GCSE Maths 1 hour and WAEC Physics Intensive with type, price, seats left, paid count, and Active status.',
        width: 944,
        height: 588,
        title: 'Managing payment links',
        caption: 'Use the actions menu (⋯) on any payment link to copy it, email it, share on WhatsApp, preview checkout, or close the link.',
      },
      steps: [
        {
          text: 'Open **Payments** and click **New payment link**, then pick **One lesson** or **Course**.',
          detail: 'You can also start straight from **Lessons → New lesson** or **Courses → New course**.',
        },
        {
          text: 'On the pricing step, switch from **Free** to **Paid**, pick the currency (**NGN**, **USD**, **GBP**, **EUR**, or **CAD**), and enter the price.',
          detail: 'For a paid course, also set how many seats are available so the link closes automatically once full.',
        },
        {
          text: 'Finish the wizard to generate your link.',
          detail: 'Click **Preview** to see the exact mobile checkout screen your payer will open.',
        },
        {
          text: 'Share the link using **Copy link**, **Send by email**, or **Share on WhatsApp**.',
        },
      ],
      tip: 'Always tap **Preview** once before sharing a new link for the first time — it opens the exact `/pay/...` screen your payer sees so you can verify the title, price, and tutor name.',
    },
    {
      id: 'closing-a-link',
      heading: 'Closing a link when you stop taking payments',
      uiPath: 'Payments → Payment links → ⋯ → Close link',
      text: 'Need to stop new payments on a lesson or course? Open the **⋯** menu on that link (either under **Payments → Payment links** or on the lesson/course card) and choose **Close link**.',
      callout: {
        tone: 'warning',
        title: 'Closing a link is safe for people who already paid',
        body: 'Closing a payment link only prevents new checkouts. Anyone who already paid keeps their lesson or course seat and their receipt.',
      },
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can someone pay on behalf of a student (for example, a family member paying for a teenager)?',
          a: 'Yes. On checkout, the payer enters their own name and email for the receipt, and can specify the student’s name so the right person is enrolled.',
        },
        {
          q: 'Why does a paid lesson never have an open share link?',
          a: 'Open share links let anyone with the URL join a free room. Paid lessons keep access restricted to verified payers and enrolled students so unpaying guests cannot enter.',
        },
      ],
    },
  ],
  action: { label: 'Open Payments', href: '/dashboard/payments' },
  related: ['get-paid', 'booking-links-and-calendly', 'schedule-a-lesson'],
}
