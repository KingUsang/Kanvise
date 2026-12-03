# Fix: joined students' details, delete a student's data, correcting an unjoined student's email (screenshots)

**Captured:** Chromium (Playwright), device scale 1, viewports 360x780, 768x1024 and 1280x900 (the Delete a student's data dialog is shot at 360x960 so the whole sheet fits), reduced motion on. Shots are the visible window, not the whole page. They come from dev-only preview pages with sample data (no database or staging login was reachable from the sandbox; staging logins are deferred by the owner):

- `/design-preview/people?role=<admin|independent>&state=<id>` for Edit student (06 STU-07)
- `/design-preview/settings?role=<admin|independent>&state=<id>` for Settings, Data and privacy (12 CFG-D, 06 STU-11)
- `/design-preview/student?state=<id>` for the student's Me page (09 SA-10)

The previews are a 404 unless the app is built with `NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1`. They draw the real components (`EditStudentDialog`, `DeleteStudentDataDialog`, `StudentMeView`) inside the real shell. An agency tutor never sees these screens (a tutor cannot edit a student or open Data and privacy), so only admin and independent tutor are shot. Id lists are in `web/src/app/design-preview/{people,settings,student}/page.tsx`.

## State ids

| Id | Screen | Roles shot |
| --- | --- | --- |
| `stu-07-edit-joined-locked` | Edit student for a student who has joined: a calm note, name, email, phone and timezone shown and disabled, one Close button | admin, independent |
| `stu-07-edit-unjoined-email` | Edit student for a student who has not joined, email changed, an invitation had been sent: the line "We'll send {First} a new invite at this address. The link we sent before stops working." | admin, independent |
| `stu-07-edit-unjoined-email-no-line` | Same, but nothing had been sent: no new-invite line, the usual hint "Invites and lesson emails go to this address." | admin, independent |
| `stu-07-edit-add-email` | An email added to a student who has none: the line that was already there ("We'll email {First} an invite to set a password and sign in...") | admin |
| `cfg-d-delete` | Settings > Data and privacy > Delete a student's data dialog: counts, new copy, no block, Delete data off until the name is typed | admin, independent |
| `cfg-d-delete-typed` | Same dialog with the name typed, Delete data on | admin, independent |
| `cfg-d` | The Data and privacy section itself (picker and Delete data under it) | admin |
| `sa-10-me` | Student Me page with a phone number in Your details | student |
| `sa-10-me-phone` | Student Me page, no phone number yet (Phone, optional, with its hint) | student |
| `sa-10-me-phone-error` | Not a preview state: the script types a number without a country code and presses Save changes, to show the field's own message | student |

Old preview states that showed the removed block: none existed (the dialog preview was never given a blocked variant). `stu-07` and `stu-07-email` (older ids, not shot again here) still render. There is no loading state for the delete dialog in the preview pattern, so there is no `cfg-d-delete-loading`.

## How to retake them

From `web/`, after `npm run build` and `npx next start -p 3131` with the flag set and the dummy `NEXT_PUBLIC_*` variables from `.github/workflows/verify.yml`:

```
BASE_URL=http://localhost:3131 node e2e/screenshots/fix-student-details-and-deletion.mjs
BOBBIN_ATLAS=<path to bobbin-appatlas> node e2e/screenshots/fix-student-details-and-deletion-compare.mjs
```

`ONLY=name1,name2` retakes some shots. `AUDIT=1` also prints, for each page at 360 px, the horizontal overflow, targets under 44 px, em dashes, banned words and forbidden phrases, and every console error, page error and failed request. If the browser is not found, set `PLAYWRIGHT_BROWSERS_PATH`.

## Files

`<role>-<state id>-<width>.png`, where the role is admin, independent or student. Side-by-side images with Bobbin (Bobbin left, Kanvise right) are in `compare/`, named `<screen>-<width>.png`. Bobbin has these two screens only at 1440 px, so each is paired with the Kanvise shot at 360, 768 and 1280 px. Only two screens have a Bobbin counterpart (`edit-add-email`, `data-section`); see REVIEW.md.

## Wording rule

None of these screens says or implies whether a person also uses Kanvise somewhere else. The joined-student note, the new-invite line, the delete dialog and the Me page read the same for every student. See "Neutral wording" in REVIEW.md.
