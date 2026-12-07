import type { HelpArticle } from '../schema'

/**
 * Money & Payouts guide — strictly aligned with verified live behaviour in web/src/.
 * Fee percentages and settlement timing will be updated once confirmed by founder.
 */
export const getPaidArticle: HelpArticle = {
  slug: 'get-paid',
  title: 'Get paid: bank account and payment links',
  summary: 'Connect your Nigerian bank account through Paystack, send payment links, and track who has paid.',
  whyThisMatters: 'You should not have to chase bank transfer screenshots on WhatsApp before every lesson. Connect your bank account once on Kanvise, send a payment link, and see every payment in one place.',
  audience: 'teaching',
  collection: 'money-and-privacy',
  icon: 'money',
  minutes: 3,
  owner: 'Kanvise Product Team',
  lastVerified: '2026-12-07',
  featured: true,
  synonyms: [
    'get paid',
    'payments',
    'payout',
    'payouts',
    'bank account',
    'paystack',
    'payment link',
    'charge',
    'price',
    'naira',
    'dollars',
    'pounds',
    'euros',
    'currency',
    'refund',
    'refunds',
    'fees',
    'invoice',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'Add bank account' },
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'New payment link' },
    { file: 'web/src/components/dashboard/payments/payments-client.tsx', label: 'Refunds are made from your Paystack dashboard.' },
  ],
  action: { label: 'Open Payments', href: '/dashboard/payments' },
  sections: [
    {
      id: 'how-money-moves',
      heading: 'How payments work on Kanvise',
      text: 'Students — or whoever is paying for their lessons — pay by card through Paystack. Once verified, the payment is routed straight to the bank account you connected.',
      visual: {
        kind: 'payout-flow',
        title: 'How a payment reaches your bank',
        caption: 'You verify your Nigerian bank account once with Paystack before creating paid lessons or courses.',
        callouts: [
          { number: 1, label: 'You send a payment link', detail: 'Set a price in NGN, USD, GBP or EUR when creating a paid lesson or course.' },
          { number: 2, label: 'Payer checks out on Paystack', detail: 'They enter their name and email (and can pay for themselves or someone else) and complete card payment.' },
          { number: 3, label: 'Tracked in Payments & paid to your bank', detail: 'Kanvise records the payment status, amount received in naira, and lesson link automatically.' },
        ],
      },
    },
    {
      id: 'add-bank-account',
      heading: 'Add your bank account',
      text: 'Before you can create a paid lesson or paid course, connect the bank account where payouts should land.',
      steps: [
        {
          text: 'Open **Payments** and press **Add bank account**.',
        },
        {
          text: 'Search for your bank and enter your 10-digit account number.',
          detail: 'Kanvise checks the account name live with Paystack before saving so money never goes to the wrong place.',
        },
        {
          text: 'Confirm that the account name shown is yours, then save.',
        },
      ],
      callout: {
        tone: 'info',
        title: 'Nigerian bank accounts only for now',
        body: 'Payout bank accounts must be Nigerian bank accounts verified through Paystack. You can still price your payment links in NGN, USD, GBP or EUR — Kanvise shows both the price paid and the naira amount received on each payment.',
      },
    },
    {
      id: 'send-a-payment-link',
      heading: 'Send a payment link for a lesson or course',
      steps: [
        {
          text: 'Create a paid lesson or a paid course — or open **Payments** and choose **One lesson** or **Course** from **New payment link**.',
        },
        {
          text: 'Set your price in naira, dollars, pounds or euros.',
          detail: 'For a paid single lesson, you can choose either a fixed time or **Let them pick after paying** so the payer picks a slot from your weekly hours once payment clears.',
        },
        {
          text: 'Share the link with **Copy link**, **Send by email**, or **Share on WhatsApp**.',
        },
      ],
      tip: 'In a tutoring agency, only Admins can open Payments or set prices. Tutors never see payment amounts or bank details.',
    },
    {
      id: 'track-and-refunds',
      heading: 'Track payments, close links and handle refunds',
      text: 'The **Payments** page shows your summary totals (**Collected**, **Waiting to be paid**, **Needs a time**, **Failed attempts**) along with two tabs: **Payments** and **Payment links**.',
      steps: [
        {
          text: 'Click any payer’s name in **Payments** to open **Payment details**, including the Paystack reference, exchange rate (for non-NGN payments), and direct link to the lesson.',
        },
        {
          text: 'To stop accepting payments on an open link, switch to **Payment links** and choose **Close link**.',
        },
        {
          text: 'If a payment needs a refund (for example, a duplicate payment or a cancelled lesson), issue the refund directly from your Paystack dashboard.',
        },
      ],
    },
  ],
  related: ['schedule-a-lesson', 'who-can-see-what', 'courses-and-plans'],
}
