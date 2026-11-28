# Fix second invitations: design and wording review

Reviewed against the Bobbin atlas (`bobbin-appatlas`, 16-auth-responsive, 17-admin-tutor-role-test, 05-students), specs 21 (AU-07), 09 (SA-01), 19 (TM-11), 01 (SH-07), 06 (STU-01, STU-04) and 00-decisions section 13a. How the shots were made is in README.md. Side-by-sides are in `compare/`.

No real staging login was reachable, so every shot comes from the design preview page with sample data. Nothing was created in Bobbin, and Bobbin's atlas branch was only read.

## Method

- Looked at at least one shot of every screen group (invitation, link problems, switcher, waiting row, import cards) at 360, 768 and 1280 px against the matching Bobbin shot. The automated check below covered every page at 360 px.
- Ran a script at 360 px over all 24 role and state pages: horizontal overflow, the size of every link, button and input (target 44 px), em dashes, and the words learner, live class, observer, guardian and waiting room.
- Loaded nine pages in the production build (`next start`) at 360 and 1280 px, with and without the account cookies, and watched the console for React errors (see "Hydration check").
- Two email addresses of the owner's Bobbin account are visible in the atlas shots used for the switcher pairs. They are covered in the side-by-sides by a grey "email hidden" box (`masks` in the compare script).

## Findings and fixes

| Screen | Issue | Status |
| --- | --- | --- |
| Student top bar switcher at 360 | The button was 40 px tall. | Fixed: 44 px (`min-h-11`). Retaken. |
| All 24 pages at 360 | Horizontal overflow. | None (0 px on every page). |
| Invitation screens | Em dashes, banned words. | None found. |
| Import check cards at 360 | A long email breaks inside the word ("casey.davis@exampl" then "e.com") next to the status chip. | Left. The card must never scroll sideways, so the email may break anywhere. The row's own width is the limit, and the full email is still readable. |
| Conflict state | The error box shows a focus ring and Accept stays visible but disabled. | Left. The alert takes focus so a screen reader reads it. Accept is disabled because the person cannot take a second role; Decline still works. |
| Waiting person in Students | Looks the same as any invited person ("Invited · yesterday"). | By design: the person has not shared their profile with this account, so the row shows only the name and email this account typed, and the invitation date. |
| Tap targets in the shots | Skip link 32x24 px, the "All" tab 42x44 px, the two radio buttons in the import dialog 20 px. | Not from this change. The skip link is hidden until focused, the tab and radios come from step 3 and the shared form controls. Left. |
| Missing network file | The browser console shows a 404 for `/_vercel/insights/script.js` on every page. | Not from this change. The analytics script only exists on Vercel. |

Checked and fine: the invitation card keeps the existing Kanvise layout (side panel at 1280 px, one card below), orange only for the primary action, destructive text in red, the person's own email shown in the heading line on the signed-out and wrong-account screens, no horizontal scroll, Accept and Decline both 48 px tall, the Sign out and continue button 48 px.

## Hydration check (production build)

| Page | 360 px | 1280 px | With account cookies |
| --- | --- | --- | --- |
| `/invite` with a has_account tutor, a has_account student and a new person (preview API answered by the test) | clean | clean | clean |
| Student Home preview, staff shell preview, student top bar switcher preview, import check preview | clean | clean | clean |
| Student Me preview | React error #418 | React error #418 | React error #418 |
| Student welcome preview | clean | clean | clean |

The #418 on the student Me page is the one that was already there (listed in the step 3 review). It was not touched. The real `/dashboard` and `/dashboard/student` shells need a signed-in session, which is not available here, so they could not be loaded. From the code: the new app cookie is read only on the server (layout and middleware) and inside effects (`useAccountAppGuard`); the phone cards use `useSyncExternalStore` with a server answer of "not a phone", and only draw inside the dialog, which opens after mount.

## Wording

| Check | Result |
| --- | --- |
| Student, not Learner | Every screen and the switcher say Student. The switcher shows "Admin", "Tutor", "Student". |
| "Tutoring agency" and "tutoring account" | The invitation lines say "{agency} is added to your account switcher". "Tutoring account" appears only in the switcher's own labels (allowed by 13a). The "Add student" note says "already uses Kanvise" and "an invitation they can accept". |
| Spec lines kept | "{agency} invited you to teach on Kanvise." (AU-07), "{agency} invited you to join the team." (TM-11), "{Tutor} has invited you to Kanvise." (SA-01), "Didn't expect this? Decline, or ignore this page. Nothing changes unless you answer." |
| Conflict | "You're already a student of {agency}. Ask them to use another email for teaching." and, for a student invitation, "You already work with {agency}. Ask them to send this invitation to a different email." Both say what to do next. |
| Em dashes | None. |

## Known differences from Bobbin

| Area | Bobbin | Kanvise | Why |
| --- | --- | --- | --- |
| Invitation layout (1440 px) | Photo panel with "You're invited. It's your call." | Plain side panel with the agency, the role and the invited email | The Kanvise invitation page already had this layout; photography is not part of the design system. |
| Button names | Accept invite, Decline | Accept, Decline (staff); Accept invitation (students) | AU-07 and SA-01 wording. |
| Student invitation | Not captured | Accept invitation only, no Decline | SA-01 has no student Decline. Owner question below. |
| Signed out, the email has a sign-in | Not captured | Sign in to accept (to the sign-in page and back), no password form, a quiet Decline for staff | New. A password form here would overwrite the person's existing password. |
| Signed in as someone else | Not captured | "This invitation is for a different email" naming both emails, Sign out and continue | New. |
| Expired, withdrawn, declined, already accepted | Title plus a Decline invite button on expired | One "Invitation unavailable" card with a Sign in button | The existing Kanvise recovery screen, unchanged. Kanvise does not offer Decline on an expired link. |
| Switcher | A role switch (Admin, Tutor) in the account menu, one organisation | An account switcher listing every account with the person's role there, and Create another account | 01 SH-07. Bobbin has one organisation per sign-in. Bobbin has no capture at 834 or 390 px, so all three widths are compared with the 1440 px shot. |
| Student top bar | Not in the atlas | The switcher appears only when the person has two or more accounts | 09 SA-03 and SH-07. |
| Students with a waiting person | No populated list | An Invited row built from what this account typed | 06 STU-01. |
| Import check | No import check in the atlas; nearest is Add student | One card per row below 640 px, the table from 640 px | Owner answer to the phone question in step 6 STU-04. |
| New person on /invite | Password-required screen | Unchanged screen, plus a quiet "Already use Kanvise? Sign in" line | Not previewed here: the new-person screen is part of `/invite` and has no preview state. |

## Owner questions

1. Should a student be able to decline an invitation from a second tutor? The spec has Accept only, so a student who does not want it ignores the page.
2. Should the tutor or admin who invited be told when the person accepts? Today nothing is sent beyond what already exists.
3. Should a signed-in person see their waiting invitations in a list (the sign-up proposal's "waiting invitation" step)? Not built; see the compatibility notes in the pull request.
