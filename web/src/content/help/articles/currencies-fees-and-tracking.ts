import type { HelpArticle } from '../schema'

export const currenciesFeesAndTrackingArticle: HelpArticle = {
  slug: 'currencies-fees-and-tracking',
  title: 'Currencies, Paystack fees, tracking payments & refunds',
  summary: 'How pricing in 5 currencies works, who pays Paystack’s processing fee, what every status means, and how to handle refunds.',
  intro: 'Kanvise charges zero platform fee on your tutoring income. Here is how international currencies, Paystack processing fees, live payment statuses, and refunds work in plain English.',
  audience: 'teaching',
  collection: 'payments',
  icon: 'money',
  minutes: 3,
  owner: 'Payments & Billing',
  lastVerified: '2026-12-13',
  synonyms: [
    'fees',
    'paystack fee',
    'transaction charges',
    'who pays fees',
    'currency',
    'usd',
    'gbp',
    'eur',
    'cad',
    'ngn',
    'naira',
    'exchange rate',
    'settlement',
    'refund',
    'refund needed',
    'needs a time',
    'failed payment',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'Collected' },
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'Waiting to be paid' },
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'Needs a time' },
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'Refund needed' },
  ],
  sections: [
    {
      id: 'currencies-and-fees',
      heading: 'Currencies and fees — who pays what?',
      text: 'You can set prices in **NGN**, **USD**, **GBP**, **EUR**, or **CAD**. Kanvise charges **no platform fee**.',
      callout: {
        tone: 'info',
        title: 'Who bears Paystack’s processing fee?',
        body: 'Your payer pays the **exact price you listed** — they never see an added card surcharge or a naira conversion line on checkout or on their receipt. **You (the tutor or agency) bear Paystack’s standard processing charge**, so the payout settled to your bank is your listed price minus Paystack’s fee. Because Paystack settles to Nigerian banks in naira, foreign currency prices lock an exchange rate for 30 minutes at checkout, and your Payments table displays both the listed currency and the naira amount received.',
      },
    },
    {
      id: 'tracking-statuses',
      heading: 'Reading your Payments dashboard and statuses',
      text: 'Open [Payments](/dashboard/payments){external} to see your **Collected** total, **Waiting to be paid** open links, **Needs a time** bookings, and **Failed attempts**. Click any row to open the full receipt reference, payer email, and linked lesson or course.',
      media: {
        kind: 'image',
        src: '/help/screenshots/v2/payments-overview-full.png',
        alt: 'Full Kanvise Payments page showing monthly totals tiles, filter chips for Paid, Pending, Failed, Needs a time, and Refund needed, and rows showing £25.00 alongside ₦51,200 received.',
        width: 1280,
        height: 800,
        caption: 'Foreign currency payments show both the listed price paid by the client and the exact naira amount received.',
      },
      comparison: {
        caption: 'What each status badge on Payments means',
        columns: ['Status', 'What it means and what to do'],
        rows: [
          ['**Paid**', 'Paystack confirmed the full amount. Receipt emailed and lesson or course seat granted automatically.'],
          ['**Paid + Needs a time**', 'Payment succeeded on a paid booking link, but the 20-minute slot hold expired or they cancelled their slot. They can pick a new time from the link in their email.'],
          ['**Pending**', 'The payer opened checkout and has not completed card payment yet.'],
          ['**Failed**', 'The card attempt was declined or cancelled. They can open the same link to try again.'],
          ['**Refund needed**', 'A course filled up or a duplicate payment occurred while checkout was in progress. Copy the Paystack reference from the row and issue a refund in your Paystack dashboard.'],
        ],
      },
    },
    {
      id: 'refunds-and-payouts',
      heading: 'Payout timing and issuing refunds',
      steps: [
        {
          text: '**When money hits your bank:** Settlement follows Paystack’s standard payout schedule for Nigerian bank accounts (typically the next business day for local cards). Track exact transfer batches inside your Paystack dashboard.',
        },
        {
          text: '**How to issue a refund:** Kanvise does not trigger automatic refunds yet. Click the payment row in [Payments](/dashboard/payments){external}, copy the Paystack reference, and issue a full or partial refund directly from your Paystack dashboard.',
        },
      ],
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can I charge recurring monthly course subscriptions?',
          a: 'Not yet. Today you can collect one-off payments for scheduled lessons, paid booking links, and fixed-price courses.',
        },
        {
          q: 'Why does the checkout screen not show a naira conversion line for USD or GBP prices?',
          a: 'To keep checkout clean and reassuring for international payers, checkout and email receipts show only the price in the currency you set. Your Payments page still records the exact naira amount received for your bookkeeping.',
        },
      ],
    },
  ],
  related: ['connect-bank-account', 'send-a-payment-link', 'booking-links'],
}
