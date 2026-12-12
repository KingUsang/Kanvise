import type { HelpArticle } from '../schema'

export const connectBankAccountArticle: HelpArticle = {
  slug: 'connect-bank-account',
  title: 'Connect your bank account to get paid',
  summary: 'Verify your Nigerian bank account once through Paystack so students and payers can pay by card and payouts land in your bank.',
  intro: 'Before you can put a price on a lesson, paid booking link, or course, connect your Nigerian bank account on the **Payments** page. Kanvise verifies your account name automatically through Paystack in seconds.',
  prerequisites: [
    'Only **Independent Tutors** and **Agency Admins** can open the **Payments** page or add a bank account.',
    'Agency **Tutors** never see bank details, amounts, or the Payments tab in their sidebar.',
    'You need a **Nigerian bank account** (10-digit NUBAN) to receive Paystack payouts.',
  ],
  audience: 'teaching',
  collection: 'payments',
  icon: 'money',
  minutes: 2,
  owner: 'Payments & Billing',
  lastVerified: '2026-12-13',
  synonyms: [
    'bank account',
    'add bank account',
    'payout setup',
    'paystack subaccount',
    'connect paystack',
    'get paid',
    'change bank account',
    'nuban',
  ],
  uiRefs: [
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'Add bank account' },
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'Verified' },
    { file: 'web/src/components/dashboard/payments/payments-view.tsx', label: 'Change' },
  ],
  sections: [
    {
      id: 'add-bank-steps',
      heading: 'Add your payout bank account step by step',
      text: 'You can add your bank account from [Payments](/dashboard/payments){external}, during initial onboarding, or right inside the **New lesson** or **New course** window the first time you pick **Paid**.',
      steps: [
        {
          text: 'Open [Payments](/dashboard/payments){external} from the sidebar and click **Add bank account**.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/payments-intro-full.png',
            alt: 'Full Kanvise Payments setup screen showing the 3-step Get paid through Kanvise card with an orange highlight on Add bank account.',
            width: 1280,
            height: 800,
            highlights: [
              { x: 25.7, y: 44.1, width: 14.6, height: 5.5, number: 1, label: 'Click Add bank account', labelPosition: 'right' },
            ],
            caption: 'You only need to connect your bank account once.',
          },
        },
        {
          text: 'Enter your tutoring or agency name, choose your Nigerian bank, and type your 10-digit account number.',
          detail: 'Kanvise resolves your account name automatically through Paystack so typos are caught before anything is saved.',
        },
        {
          text: 'Confirm the verified account name and save.',
          detail: 'Your **Payments** page immediately shows your bank strip with a green **Verified** badge, and **Paid** pricing unlocks across lessons, booking links, and courses.',
          media: {
            kind: 'image',
            src: '/help/screenshots/v2/payments-overview-full.png',
            alt: 'Full Kanvise Payments page showing the Verified bank account strip for Ada Okafor Tutoring ending in 4821 with a Change button on the right.',
            width: 1280,
            height: 800,
            caption: 'Click Change on your verified bank strip any time you need to switch to a different bank account.',
          },
        },
      ],
      links: [
        { label: 'Next: Send a payment link', href: '/help/send-a-payment-link' },
        { label: 'Open Payments in Kanvise', href: '/dashboard/payments', external: true, variant: 'outline' },
      ],
    },
    {
      id: 'faq',
      heading: 'Common questions',
      faqs: [
        {
          q: 'Can I change my payout bank account later?',
          a: 'Yes. Open Payments and click Change on the verified bank strip. New payments will settle to your updated bank account immediately.',
        },
        {
          q: 'Who in a tutoring agency can see or edit the bank account?',
          a: 'Only Agency Admins. Agency Tutors never see the Payments page, bank account details, or how much a student paid.',
        },
      ],
    },
  ],
  related: ['send-a-payment-link', 'currencies-fees-and-tracking', 'booking-links', 'who-can-see-what'],
}
