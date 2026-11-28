# Fix second invitations: design and wording review

Reviewed against the Bobbin atlas (`bobbin-appatlas`, 16-auth-responsive, 17-admin-tutor-role-test, 05-students), specs 21 (AU-07), 09 (SA-01), 19 (TM-11), 01 (SH-07), 06 (STU-01, STU-04) and 00-decisions section 13a. How the shots were made is in README.md. Side-by-sides are in `compare/`.

No real staging login was reachable, so every shot comes from the design preview page with sample data, plus two screens of the real `/invite` page with the API answer faked in the browser. Nothing was created in Bobbin, and the atlas branch was only read.

## Method

- Looked at the shots of every screen group (invitation, new person, bad link, link problems, switcher, waiting row, import cards) at 360, 768 and 1280 px next to the matching Bobbin shot.
- Ran a script at 360 px over all 26 role and state pages: horizontal overflow, the size of every link, button and input (target 44 px), em dashes, the words learner, live class, observer, guardian and waiting room, and a text check that no page text contains "already use", "already uses", "belongs to another account", "start your", "own account", "another account" or "existing account".
- Loaded the same 26 pages at 1280 px in the production build (`next start`) and watched the console for React errors (see "Hydration check").
- Two email addresses of the owner's Bobbin account are visible in the atlas shots used for the switcher pairs. They are covered in the side-by-sides by a grey "email hidden" box (`masks` in the compare script). The accept-invite Bobbin shots show no email.

## Neutral wording

Rule: nobody is told whether a person already uses Kanvise. That is Kanvise's own business. An inviter (admin, tutor, independent tutor) gets the same message and the same response shape whether or not the person has a sign-in. The invited person's own invitation page may change its controls (Sign in to accept, or Accept and Decline), but it never says the person already uses Kanvise and never offers to start an account.

What was removed, and where:

| Where | Before | Now |
| --- | --- | --- |
| Add student toast | "{name} already uses Kanvise. We've sent an invitation they can accept." | "Student added." for everyone |
| Edit a waiting student | A note that the person belongs to another account, and a 403 | No note. The edit changes only this account's invitation record and answers 200 like any edit |
| Add tutor and add team member | "If they already use Kanvise, they'll sign in with their existing password..." | "We'll email {name} an invite to join {agency}." |
| `/invite` for a new person | "Already use Kanvise? Sign in" line | Removed |
| `/invite` for a person who must sign in | A line about keeping an existing sign-in and the account switcher | "Accept to join {agency}." or "Accept to see your lessons with {tutor}." |
| Settings, delete a student's data | "is also a student in another account" | "{Name}'s data can't be deleted from here. Remove them from your students instead." |
| API, inviter responses | `needs_acceptance`, and `created` that depended on the profile | `{ id, created: true, invited, invitation_failed }` for everyone; no `needs_acceptance` anywhere |
| API, invitation preview | the old preview field | `sign_in_required`, returned only for a valid token that was sent to the invited email |
| Design preview ids | `au-07-existing-*`, `au-07-signed-out-has-account` | `au-07-signed-in-*`, `au-07-signed-out-sign-in` |

What the invited person's own page may adapt: Sign in to accept (signed out and a sign-in is needed), Accept and Decline (signed in as the invited email), "This invitation is for a different email" with Sign out and continue, and the role conflict message ("You're already a student of {agency}. Ask them to use another email for teaching."). The conflict message is shown only on the person's own link and names the agency that invited them, not any other account. There is no "start your own account" option on any invitation screen. The invitation page never offers starting an account.

Left alone, and listed in the pull request: the sign-up page text "An account already uses this email" (spec 21, not in this change), and a generic line in the remove-team-member dialog ("If they aren't in another account on Kanvise, they can no longer sign in", TM-09) that reads the same for everyone.

## Auth pages later work

Sign-in, sign-up and the other auth pages must use the Bobbin atlas for reference: branch `origin/research/bobbin-appatlas`, folder `scratch/bobbin-appatlas/16-auth-responsive/` (44 states at desktop 1440, tablet 834 and mobile 390, with screenshots, evidence json and `spec.md`). This change only touches the invitation page. The accept-invite states below are the part of that atlas that applies here.

## Accept-invite states against Bobbin

Bobbin captures are 1440, 834 and 390 px; Kanvise shots are 1280, 768 and 360 px. Side-by-sides are `compare/<name>-<width>.png`.

| Bobbin state | Our state id (side-by-side) | What matches | What differs and why |
| --- | --- | --- | --- |
| existing-account | `au-07-signed-in-tutor` (`invite-tutor`), `au-07-signed-in-team` (`invite-team`), `au-07-signed-in-student` (`invite-student`), `au-07-signed-out-sign-in` (`invite-signed-out`) | Heading names the agency, one primary Accept, a secondary Decline, the same closing line "Didn't expect this? Decline, or ignore this page. Nothing changes unless you answer." Both put the decision first and change nothing until it is made. | Bobbin's body text says "You'll keep using your existing Bobbin account, and you can belong to more than one organization." Kanvise does not say this: it would tell the person (and anyone looking over their shoulder) that they already use Kanvise. Kanvise shows "Accept to join {agency}." Bobbin uses a photo panel and the label "Accept invite"; Kanvise keeps its plain side panel (agency, role, invited email) and the AU-07 and SA-01 labels Accept and Accept invitation. A student has no Decline (SA-01). Signed out has no Bobbin counterpart (Bobbin shows Accept and Decline to anyone); Kanvise shows Sign in to accept and no password form, because a password form would replace the person's own password. |
| password-required | not previewed; shot from the real page: `tutor-au-07-new-person` (`invite-new-person`) | Same question: who invited you, and how do you continue. A quiet Decline for staff. | Bobbin shows the two password fields on the invitation page itself and its text says the email is not confirmed yet. Kanvise offers Continue with Google or Continue with email, and the password is set on the next page (existing flow, not changed here). Kanvise says nothing about confirmation. |
| expired | `au-07-expired` (`invite-expired`; tutor and student) | Says the invite expired and to ask the agency for a new one. | Bobbin has a Decline invite button on the page. Kanvise shows the one "Invitation unavailable" card with a Sign in button, with no Decline on an expired link. Existing Kanvise recovery screen, unchanged. |
| declined | `au-07-declined` (`invite-declined`) | States that the invite was declined. | Bobbin adds "If you change your mind, ask {agency} to send you a new one." Kanvise shows only "You've declined this invitation." and no button. Left: one short line is enough, and no wording is invented here. |
| withdrawn | `au-07-withdrawn` (`invite-withdrawn`) | States that the invite was withdrawn. | Bobbin adds "Ask {agency} if you still need to join them." Kanvise shows the "Invitation unavailable" card with a Sign in button. Existing Kanvise recovery screen. |
| already-accepted | `au-07-already-accepted` (`invite-already-accepted`) | Says it was accepted and offers the way in (Go to sign in / Sign in). | Bobbin says "You've already joined {agency}" in the heading, with the photo panel. Kanvise uses its "Invitation unavailable" heading. Existing recovery screen. |
| invalid-link | not previewed; shot from the real page with the preview answered 404: `tutor-au-07-invalid-link` (`invite-invalid-link`) | Says the link cannot be used and what to do (check the full link, ask for another). | Bobbin's heading is "Invalid link" and the text says the link is missing part of its address. Kanvise uses the "Invitation unavailable" heading and a Sign in button. |
| (none; Kanvise only) | `au-07-suspended`, `au-07-agency-unavailable`, `au-07-profile-not-ready`, `au-07-link-gone` (tutor and student, 360, 768, 1280 px; no side-by-side because Bobbin has no matching state) | Same narrow card as the other link problems, but with no Sign in button: the person got here by pressing Accept, so they are already signed in and the button would lead nowhere. (The expired, withdrawn and already accepted screens keep it, since a signed-out visitor can reach them.) | Bobbin's atlas has no state for a suspended membership, a switched-off agency or a profile that is not ready, and it shows withdrawn for a link that is gone. Kanvise gives each its own plain sentence (the API's wording) and no "Try again", because trying again cannot help, and no button at all. `au-07-link-gone` says only "This invitation is no longer available. Ask the person who invited you to check it." because the link may have been accepted by someone else, declined or withdrawn. |

Possible follow-up for the auth work, not done here: Bobbin's link-problem screens give each state its own heading and a next step (declined, withdrawn). Kanvise shows one shared card. The wording is left as the product already had it.

## Findings and fixes

| Screen | Issue | Status |
| --- | --- | --- |
| All 26 pages at 360 | Horizontal overflow. | None (0 px on every page). |
| Invitation screens | Em dashes, banned words, the forbidden phrases listed under Method. | None found. |
| New person on `/invite` at 360 | The quiet Decline link is 53x20 px. | Left. It is the existing text link of the page, unchanged by this work. The primary buttons are 48 px. |
| Import check cards at 360 | A long email breaks inside the word next to the status chip. | Left. The card must never scroll sideways, so the email may break anywhere. The full email is still readable. |
| Conflict state | The error box shows a focus ring and Accept stays visible but disabled. | Left. The alert takes focus so a screen reader reads it. Accept is disabled because the person cannot take a second role; Decline still works. |
| Waiting person in Students | Looks the same as any invited person ("Invited" and a date). With invitations switched off at import, a person who must accept is listed as Invited with no date, like a new person added the same way (a record that is never emailed holds the place). | By design: every invited student looks the same to the inviter, whether or not the person has a sign-in. The row shows only the name and email this account typed. |
| Tap targets in the shots | Skip link 32x24 px, the "All" tab 42x44 px, the two radio buttons in the import dialog 20 px. | Not from this change. The skip link is hidden until focused, the tab and radios come from step 3 and the shared form controls. Left. |
| Missing network file | The browser console shows a 404 for `/_vercel/insights/script.js` on every page. | Not from this change. The analytics script only exists on Vercel. |

Checked and fine: the invitation card keeps the existing Kanvise layout (side panel at 1280 px, one card below), orange only for the primary action, destructive text in red, the person's own email shown on the signed-out and wrong-account screens, Accept and Decline both 48 px tall.

## Hydration check (production build)

All 26 pages loaded at 1280 px (and the 360 px audit run also watched the console): no React errors and no page errors. The two real `/invite` pages (new person, bad link) used a faked preview answer. The 24 shots of the four accept failure states were retaken after the Sign in button was removed (production build, `NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1`): no page errors; the only console message is a 404 for `/_vercel/insights/script.js`, which exists only on Vercel. The earlier check also covered cookies and the student Me preview; the existing React error #418 on the student Me page (listed in the step 3 review) is not touched by this change and is not in this set. The real `/dashboard` and `/dashboard/student` shells need a signed-in session, which is not available here.

## Wording

| Check | Result |
| --- | --- |
| Student, not Learner | Every screen and the switcher say Student. The switcher shows "Admin", "Tutor", "Student". |
| "Tutoring agency" and "tutoring account" | "Tutoring account" appears only in the switcher's own labels (allowed by 13a). |
| Spec lines kept | "{agency} invited you to teach on Kanvise." (AU-07), "{agency} invited you to join the team." (TM-11), "{Tutor} has invited you to Kanvise." (SA-01), "Didn't expect this? Decline, or ignore this page. Nothing changes unless you answer." |
| Conflict | Both messages say what to do next. |
| Em dashes | None. |

## Known differences that are not fixed

These come from the review of this change. Each is a choice the owner has not made yet, and each is listed as an owner question in the pull request summary (the question numbers below are the ones used there).

| Area | What an inviter can still notice | Why it was left |
| --- | --- | --- |
| Edit a student | For a student who joined another account and whose profile belongs there, an edit of name, phone or timezone answers 200 and saves nothing, and the goal still saves. For a student this account owns, the same edit saves. | Locking name, phone and timezone for every joined student is the consistent answer, but it removes an edit admins have today. Owner question 10. |
| Settings, delete a student's data | The delete is blocked (with neutral text) only for a person who belongs to other accounts. | Blocking it for every joined student removes the feature. Owner question 11. |
| Add a student who has no sign-in yet and was added by another account | The second account is attached at once and sees the typed name, phone and timezone of the first. | Existing behaviour of `import_roster_students`, older than this change. Pull request, "Known, not fixed". |
| Add student with an email whose profile is inactive, or a staff profile that has not joined | 503 instead of 201. | Existing `NOT_ELIGIBLE` path. Owner question 7. |

## Known differences from Bobbin (other screens)

| Area | Bobbin | Kanvise | Why |
| --- | --- | --- | --- |
| Switcher | A role switch (Admin, Tutor) in the account menu, one organisation | An account switcher listing every account with the person's role there, and Create another account | 01 SH-07. Bobbin has one organisation per sign-in. Bobbin has no capture at 834 or 390 px, so all three widths are compared with the 1440 px shot. |
| Student top bar | Not in the atlas | The switcher appears only when the person has two or more accounts | 09 SA-03 and SH-07. |
| Students with a waiting person | No populated list | An Invited row built from what this account typed | 06 STU-01. |
| Import check | No import check in the atlas; nearest is Add student | One card per row below 640 px, the table from 640 px | Owner answer to the phone question in step 6 STU-04. |

## Owner questions

1. Should a student be able to decline an invitation from a second tutor? The spec has Accept only, so a student who does not want it ignores the page.
2. Should the tutor or admin who invited be told when the person accepts? Today nothing is sent beyond what already exists.
3. Should a signed-in person see their waiting invitations in a list (the sign-up proposal's "waiting invitation" step)? Not built; see the compatibility notes in the pull request.
4. Should a person who must accept be shown anything in Students beyond "Invited"? Today nothing else is shown.
5. Should an email that is already set on a student who has not joined be editable (reissue the invitation on change)? Today it is not, for everyone: remove the student and add them again.
