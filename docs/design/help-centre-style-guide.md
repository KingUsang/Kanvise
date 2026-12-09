# Kanvise Help Centre — Style Guide & Article Template

**Status:** Current  
**Owner:** Kanvise Product Team  
**Last verified:** 2026-12-07

Use this guide whenever you add or update an article under `web/src/content/help/articles/`. A teammate should be able to add a consistent, accurate article in an afternoon.

---

## 1. Voice & Writing Rules

1. **Write like a knowledgeable colleague sitting beside the reader.** Start with *what the feature is for* and *when to use it* (`whyThisMatters`), then give short numbered steps.
2. **Keep sentences short and plain.** Aim for under 20 words per sentence. Avoid SaaS jargon ("leverage", "seamless", "empower", "streamline", "utilize").
3. **Bold exact button and tab labels.** Wrap real UI strings in `**double asterisks**` (e.g., `Press **New lesson**`) and verify the exact text against the running app.
4. **Use real tutoring examples with invented names only.** Example: *Amara O.*, *Michael*, *GCSE Maths*, *simultaneous equations*. Never use real student or tutor details.
5. **Describe only what works today.** Never mention planned features or hidden settings. If a screen and a doc disagree, check the running app and flag the discrepancy.

---

## 2. Kanvise Vocabulary (Enforced Automatically by CI)

`web/src/content/help.test.ts` fails CI if any visible article text uses a forbidden word.

| Always use | Never use in article prose |
|---|---|
| **Student** | learner |
| **Course** / **Lesson** | class, live class, session |
| **Homework** | assignment |
| **Quiz** | mock, mock exam |
| **Lesson summary** | report (for what a tutor writes after a lesson) |
| **Independent Tutor** / **tutoring agency** | school, tutorial centre, tutoring business |
| **Admin** / **Tutor** | observer |
| **Students or whoever pays for their lessons** | parent, guardian |
| **Starting Check** | diagnostic |
| *(describe what the screen says)* | waiting room |

*(Legacy words like `assignment`, `learner`, or `live class` ARE allowed inside the `synonyms` array so users searching those terms still find the right Kanvise guide.)*

---

## 3. Choosing Visuals Per Article

Pick the lightest visual that genuinely teaches better than text:

- **Visual walkthrough (`visual`)**: Best for multi-step concepts (`summary-complete-flow`, `payout-flow`, `student-join-flow`) with numbered Indigo callout pins (`1`, `2`, `3`) and text captions.
- **Comparison table (`comparison`)**: Best for binary choices (*One lesson vs. Course*, *With email vs. Without email*).
- **Role matrix (`matrix`)**: Best for permission/visibility questions (*Admin vs. Tutor vs. Student*).
- **Pure text + numbered steps + tip**: Best for fast 2-minute tasks where visuals add noise.

Every visual must be backed by complete written steps so screen-reader users and people on slow connections never lose an instruction.

---

## 4. Copy-Paste Article Template

Create `web/src/content/help/articles/<your-slug>.ts`, then register it in `web/src/content/help/index.ts`:

```ts
import type { HelpArticle } from '../schema'

export const myNewArticle: HelpArticle = {
  slug: 'my-new-article',
  title: 'Short task-focused title',
  summary: 'One plain sentence shown on the Help Centre card.',
  whyThisMatters: 'One or two sentences explaining what this is for and when to use it.',
  audience: 'teaching', // 'teaching' | 'agency' | 'student'
  collection: 'lessons', // 'classroom' | 'lessons' | 'money-and-privacy' | 'courses' | 'people'
  icon: 'calendar', // see HelpIconName in schema.ts
  minutes: 2,
  owner: 'Kanvise Product Team',
  lastVerified: '2026-12-07', // YYYY-MM-DD — update every time you verify against the live app
  synonyms: ['common phrase', 'everyday word'],
  // Every uiRef is checked by help.test.ts so button renames flag this article in CI:
  uiRefs: [
    { file: 'web/src/components/dashboard/lessons/lessons-list-view.tsx', label: 'New lesson' },
  ],
  action: { label: 'Open Lessons', href: '/dashboard/lessons' },
  sections: [
    {
      id: 'first-section',
      heading: 'Section heading',
      text: 'Brief context before steps.',
      steps: [
        {
          text: 'Open **Lessons** and press **New lesson**.',
          detail: 'Optional extra context explaining what happens next.',
        },
      ],
      tip: 'Optional helpful tip.',
    },
  ],
  related: ['schedule-a-lesson'],
}
```

---

## 5. Capturing and Refreshing Real Product Screenshots

Every launch article uses real rendered Kanvise UI screenshots stored under `web/public/help/screenshots/` — captured from `/design-preview/*` with invented demo data (never real customer accounts).

To regenerate all screenshots (or specific ones) after a UI change:

```powershell
# Terminal 1: start the local Next.js dev server with design previews enabled
$env:NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW='1'
$env:NEXT_PUBLIC_SUPABASE_URL='http://127.0.0.1:54321'
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY='preview-anon-key'
$env:NEXT_PUBLIC_API_URL='http://127.0.0.1:54321'
npm run dev --workspace=web -- -p 3105 -H 127.0.0.1

# Terminal 2: capture all screenshots (or pass specific IDs, e.g. `payments-overview`)
node web/scripts/help-media/capture-screenshots.mjs
```

Rules for screenshots:
- Always use `deviceScaleFactor: 2`, reduced motion, and invented demo names.
- Crop tightly to the relevant dialog, card, or mobile viewport (`frame: 'mobile'` for phone screens).
- Always pair every screenshot with full descriptive `alt` text and a caption so the guide works completely without images.
- `help.test.ts` automatically verifies that every screenshot referenced by an article exists on disk.

---

## 6. Before Opening Your PR

1. Run `npm test --workspace=web -- help` — confirms unique slugs, valid links, zero banned vocabulary words, valid `uiRefs` in real files, screenshot existence, and search matches.
2. Preview `/help` and `/help/<your-slug>` on both a phone width (`390px`) and laptop width (`1280px`).
3. Update `lastVerified` to today's date (`YYYY-MM-DD`).
4. Target your PR into `staging` (never `main`).
