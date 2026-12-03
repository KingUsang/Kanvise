# Fix: invitations for people who must sign in to answer (screenshots)

**Captured:** Chromium (Playwright), device scale 1, viewports 360x780, 768x1024 and 1280x900, reduced motion on. Shots are the visible window, not the whole page. They come from a dev-only preview page with sample data (no database or staging login was reachable from the sandbox; staging logins are deferred by the owner):

- `/design-preview/invite?role=<who sees it>&state=<id>`

Two screens come from the real `/invite` page instead, with the invitation preview answer faked in the browser by the script (no API or database): `au-07-new-person` (a person who sets a password on the next page) and `au-07-invalid-link` (the link is not valid).

State ids are listed in `web/src/app/design-preview/invite/page.tsx`. The preview is a 404 unless the app is built with `NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1`. The invitation screens are drawn by the same components the `/invite` page uses (`SignInInvitation`, `InviteFrame`, `Recovery`), the switcher shots use the real shell and the real student top bar, and the roster shots use the real Students list and import dialog.

## State ids

| Id | Screen | Roles shot |
| --- | --- | --- |
| `au-07-signed-in-tutor` | Invitation to teach, signed in as the invited email (Accept, Decline) | tutor |
| `au-07-signed-in-team` | Invitation to join the team (Accept, Decline) | admin |
| `au-07-signed-in-student` | Invitation from a tutor (Accept invitation only) | student |
| `au-07-signed-out-sign-in`, `au-07-signed-out-student` | Signed out, a sign-in is needed: Sign in to accept, no password form | tutor, admin (`-sign-in`); student (`-student`) |
| `au-07-new-person` | Real page, person who sets a password on the next page (Continue with Google or email) | tutor |
| `au-07-invalid-link` | Real page, link that is not valid | tutor |
| `au-07-wrong-account` | Signed in as someone else: Sign out and continue | tutor, admin, student |
| `au-07-accepting`, `au-07-accept-error`, `au-07-conflict` | Busy, retry line, role conflict | tutor |
| `au-07-declined`, `au-07-expired`, `au-07-withdrawn`, `au-07-already-accepted` | Link problems (expired also as student) | tutor (student for expired) |
| `au-07-suspended`, `au-07-agency-unavailable`, `au-07-profile-not-ready`, `au-07-link-gone` | Accept failures that trying again cannot fix, each with its own sentence, no Try again and no Sign in button (the person is already signed in) | tutor, student |
| `sh-07-two-accounts` | Account switcher open with two accounts | admin, tutor, student |
| `stu-01-waiting` | Students list with students who have not accepted yet (Invited) | admin, independent |
| `stu-04-check-phone` | Import check: cards below 640 px, table from 640 px | admin, independent |

## How to retake them

From `web/`, after `npm run build` and `npx next start -p 3131` with the flag set and the dummy `NEXT_PUBLIC_*` variables from `.github/workflows/verify.yml`:

```
BASE_URL=http://localhost:3131 node e2e/screenshots/fix-second-invitations.mjs
BOBBIN_ATLAS=<path to bobbin-appatlas> node e2e/screenshots/fix-second-invitations-compare.mjs
```

## Files

`<role>-<state id>-<width>.png`. The role on invitation screens is the invited role (tutor, admin for a team invitation, student). Side-by-side images with Bobbin (Bobbin left, Kanvise right) are in `compare/`, named `<screen>-<width>.png`. Bobbin's captures are at 390, 834 and 1440 px, so each is paired with the Kanvise shot at 360, 768 and 1280 px.

## Wording rule

No inviter-facing screen says or implies whether a person already uses Kanvise. The invited person's own page says "Sign in to accept" when a sign-in is needed. No invitation screen offers to start an account. See "Neutral wording" in REVIEW.md. The side-by-sides cover all seven Bobbin accept-invite states (table "Accept-invite states against Bobbin" in REVIEW.md). Auth pages work later (sign-in, sign-up, the others) must use the Bobbin atlas, `16-auth-responsive`.
