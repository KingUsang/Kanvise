# Fix student details and deletion: design and wording review

Reviewed against the Bobbin atlas (`bobbin-appatlas`, 05-students and 14-settings), specs 06 (STU-07, STU-11), 12 (CFG-D), 09 (SA-10) and 00-decisions section 13a (words we don't use). How the shots were made is in README.md. Side-by-sides are in `compare/`.

No real staging login was reachable, so every shot comes from the design preview pages with sample data. Nothing was created in Bobbin, and the atlas branch was only read.

## Method

- Looked at every shot at 360, 768 and 1280 px (45 shots, plus 6 side-by-sides).
- Ran the script with `AUDIT=1` at 360 px over all 15 role and state pages: horizontal overflow, the size of every visible link, button and input (target 44 px), em dashes, the words learner, live class, observer, guardian and waiting room, and a text check that no page text contains "already use", "already uses", "belongs to another account", "start your", "own account", "another account", "other account", "existing account" or "elsewhere".
- Loaded all 15 pages at 360, 768 and 1280 px in the production build (`next start`) and watched the console and the network (see "Hydration and console check").
- Two email addresses of the owner's Bobbin account are visible in the Bobbin edit shot used for the `edit-add-email` pair (the Email field and the Client field). They are covered by a grey "email hidden" box (`masks` in the compare script).

## Neutral wording

Rule from PR #83: nobody is told whether a person also uses Kanvise elsewhere, and an account gets the same answer (same message, status and shape) in every case. Per screen:

| Screen | What it says | Does it vary by who the person is? |
| --- | --- | --- |
| Edit student, joined | "{First} keeps these details up to date on their own Me page, so you can't change them here." Email hint: "{First} signs in with this email. They can change it in their own settings." | No. The only input is the student's own status (joined). Same text for every joined student ("This student" when there is no first name). |
| Edit student, new-invite line | "We'll send {First} a new invite at this address. The link we sent before stops working." | No. Shown when the student had an invitation sent and the address is changed. It never depends on whether the new address is known. |
| Edit student, no line | The usual hint "Invites and lesson emails go to this address." | No. The same screen whether the new address is free or belongs to someone who uses Kanvise: the save answer is the same too. |
| Edit student, add email | "We'll email {First} an invite to set a password and sign in. Lesson emails reach them once they accept." (unchanged) | No. |
| Delete a student's data | Same dialog and same answer for every student (the answer's numbers are the same too: the shared avatar is not counted). Second line: "{First}'s name, contact details and sign-in are deleted as well once nothing else in Kanvise depends on them." | No. No block, no alert, no mention of other accounts. This line is a known soft spot, see owner question 4 in the pull request summary (open, to be answered with question 3 before shipping). |
| Me, Phone | "Phone (optional)", hint "Your tutor can use it to message you on WhatsApp." | No. |

Text check at 360 px found none of the forbidden phrases on any page. The tests also pin it (`student-dialogs.test.tsx`, `settings-sections.test.tsx`, the three preview tests).

## Design and wording review per screen

### STU-07 Edit student, a student who has joined (`stu-07-edit-joined-locked`; admin, independent)

- The dialog opens with one calm note in a soft grey block (muted text, not red, not an alert), because the lock is a normal rule and not an error. The five fields (first name, last name, email, phone, timezone) show their current values and are disabled. The footer has one primary Close button: no Save, no Cancel, so nothing suggests an edit is possible. At 360 px the dialog is a full sheet with the footer pinned, as for every dialog in the app.
- The note says why and where to go ("their own Me page"). It uses "Me page", the name of the student's own screen (spec 09 SA-10), and "student" never appears as "learner".
- Bobbin has no matching state. Bobbin's Edit student lets an admin edit every field, including the email of a student who has joined. Kanvise differs on purpose: a joined student's details belong to the student.
- Roles: an agency tutor has no Edit button on the student page (the existing preview test pins it), so no tutor shot.

### STU-07 Edit student, an unjoined student with the email changed (`stu-07-edit-unjoined-email`, `stu-07-edit-unjoined-email-no-line`; admin, independent)

- The email field is editable, the hint under it says what a change does, in plain words: a new invite goes out and the old link stops working. The line appears only when a link had been sent and the address differs from the saved one. When nothing had been sent, the hint stays at "Invites and lesson emails go to this address.", because nothing will be emailed. This is the same rule as the API ("sent" means a real invitation record exists).
- Footer: Cancel and Save changes, as before. Save changes is the single primary action. At 360 px the footer buttons are full width and 44 px or taller.
- Bobbin has no counterpart for a corrected address (its Edit only adds an address to a student with none; the same dialog is used, see below).

### STU-07 Edit student, an email added (`stu-07-edit-add-email`; admin) with Bobbin side-by-side

- The existing line is unchanged. This one shot proves it.
- Against Bobbin `student--edit-email-filled` (`compare/edit-add-email-*.png`): both put First name, Last name, Email, Phone or Client, Timezone in one modal, with Cancel and a primary Save changes, and both say an invite goes to the new address. Bobbin's line is "We'll email {name} an invite to set a password and sign in. Your organization's emails reach them once they accept." Kanvise's is "We'll email {First} an invite to set a password and sign in. Lesson emails reach them once they accept." It keeps the Kanvise word for what the person receives (lesson emails). Bobbin has a Client picker (Kanvise has no clients) and no Phone. Bobbin's primary button is yellow, Kanvise's is the product blue.
- One thing seen here, not from this change: while an address is typed for a student who had none, the hint under the Email field still reads "Leave blank for a student with no email of their own..." (the default hint) next to the "We'll email {First}..." line below the form. It is true but slightly redundant. Left, because it is the existing dialog and the line is shown by design. It could be cleaned in a later pass.

### CFG-D Delete a student's data (`cfg-d-delete`, `cfg-d-delete-typed`; admin, independent) with Bobbin side-by-side for the section

- The dialog is one sheet: "Deleted straight away" (two lines and the counts "4 notes · 2 courses · 12 homework · 3 quizzes"), "What stays" (four lines), Export first, Type {name} to confirm, Cancel and a red Delete data. At 360 px it needs 960 px of height, so the 360 px shots are taken at 360x960 to show it whole, the footer pinned at the bottom (a normal phone would scroll the middle). Delete data is off until the name matches and the counts have loaded; the second shot has it on.
- The block is gone: no alert, no "can't be deleted from here". The dialog is the same for every student. The first line says what this account holds and removes, and the second says the profile and sign-in go "once nothing else in Kanvise depends on them". That wording is neutral (it names no other account) but it does hint that something could depend on them. It is the same family as the TM-09 line from PR #83. This is owner question 4.
- Delete data uses the danger style, destructive confirmation by typing the name, as before. The Cancel button stays 44 px tall.
- Bobbin (`compare/data-section-*.png`): Bobbin has a "Data export" page (GDPR export by user type and user) and no deletion. Kanvise keeps export and delete as two cards in Data and privacy. Nothing in Bobbin to match for the dialog, so the pair shows the section only (`cfg-d`).

### SA-10 Me, the new Phone field (`sa-10-me`, `sa-10-me-phone`, `sa-10-me-phone-error`; student)

- Phone sits in the Your details card after the names and before Timezone, labelled "Phone (optional)", type tel (phone keyboard on a phone), with the hint "Your tutor can use it to message you on WhatsApp." It is the same label as the Add student form. The field has its own row, wider than the name pair; on a phone it looks the same as the name fields.
- Save changes stays off until something changes; the error shot (a number without a country code) shows the field's own red message "That phone number doesn't look right. Include the country code." under it, the same words as the roster form.
- A phone already stored that does not fit the rule (for example one imported without a country code) is shown as it is. If the student changes only their name or timezone it is neither checked nor sent, so Save works. If they edit the phone, the same check applies as for any new number. No separate screenshot: the field looks the same.
- Bobbin has no student app, so no side-by-side.

## 360 px audit

| Page | Overflow | Targets under 44 px | Em dash | Banned words and phrases |
| --- | --- | --- | --- | --- |
| `stu-07-edit-joined-locked`, `stu-07-edit-unjoined-email`, `stu-07-edit-unjoined-email-no-line` (admin, independent: 6 pages) | 0 px | Only the email link of the student page behind the dialog (204x20, not in the dialog). Inside the dialog every field and button is 44 px or more. | none | none |
| `stu-07-edit-add-email` | 0 px | none | none | none |
| `cfg-d-delete`, `cfg-d-delete-typed` (admin, independent: 4 pages) and `cfg-d` | 0 px | none | none | none |
| `sa-10-me`, `sa-10-me-phone`, `sa-10-me-phone-error` | 0 px | The "Reset your password." link (159x20) and the Push and Email reminders switches (48x28) | none | none |

The small targets are the existing student page link, the existing Me page link and the existing switches. None comes from this change. The new Phone input is 44 px tall.

## Hydration and console check

All 15 pages loaded at 360, 768 and 1280 px in the production build (`NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1`, 45 loads):

- Edit student pages (`/design-preview/people`) and Settings pages (`/design-preview/settings`): no React errors, no page errors. The only failed request on any page is a 404 for `/_vercel/insights/script.js` (the analytics script exists only on Vercel).
- Student Me pages (`/design-preview/student`, 9 loads): React error #418 (a hydration text mismatch) on every load, the existing one recorded in `docs/design/screenshots/03-people-settings/REVIEW.md` and again in the fix-second-invitations review. It is probably the clock text in the timezone picker ("Lagos (GMT+1) · 2:16 AM"), which differs between the server render and the browser. The Phone field adds no time-dependent text. Not fixed here. The page renders the same text after hydration.
- The real `/dashboard/students/[id]`, `/dashboard/settings` and `/dashboard/student/me` pages need a signed-in session, which is not available here.

## Wording

| Check | Result |
| --- | --- |
| Student, not Learner | Every screen says Student. |
| "Tutoring agency" and "tutoring account" | Neither appears on these screens. |
| Em dashes | None in the pages, this file or the README. |
| Tone | Plain, no jargon. The joined note and the new-invite line say what happens and what to do next. |

## Known differences

Each of these is a result of the chosen design (the cheap fix) and is listed in the pull request summary under "Known, not fixed".

| Area | What can still be noticed | Why it was left |
| --- | --- | --- |
| Replace path changes the student id | When the corrected address belongs to a person who already has a profile (or the student was waiting on this account's invitation), the student is added again for the new address and the old row is retired. The student page then opens at a new id. When the profile is this account's own and the address is free, the id stays. A technical person watching the address bar can tell the two apart. | Hiding it needs per-account contact records (OQ-20). Owner question 8. |
| Records beyond courses, notes, goal and consent stay with the old row | Attendance taken through a join link, quiz attempts, homework and submissions are not moved to the new student. Nothing is deleted, the old profile is kept. | Moving them is a larger, riskier change. |
| An unjoined person with no sign-in attached from another account | An edit of name, phone or timezone still answers 200 and saves no shared field (the goal saves). The same corner as before this change. | Pinned by a test as a known limit. The fix is OQ-20. |
| Tutors whose home is another account | `team-roster.ts` has the same silent no-op, and a tutor's email stays locked there (`EMAIL_LOCKED`). | Out of scope: this change is about students. Owner question 2. |
| Attendance rows keep the real name after a kept profile | When a person keeps their profile because they are in another account, this account's past attendance lists still show their real name, where a fully deleted student shows as "Deleted student". | Attendance is kept on purpose (spec 06 STU-11). **Open owner question 3, to be answered before shipping:** until then an admin can tell this case from a fully deleted student, which the owner rule says must not happen. Behaviour left as it is. |
| Superseded: the fix-second-invitations note | The table "Neutral wording" and "Known differences that are not fixed" in `docs/design/screenshots/fix-second-invitations/REVIEW.md` say a student's data "can't be deleted from here" and that the delete is blocked for a person in other accounts (in the code, the `STUDENT_NOT_DELETABLE` answer and the preview's `blocked` flag), and that an unjoined student's email cannot be edited. This change replaces that behaviour: the block, the flag and the answer are gone, and the email can be corrected. The older file is left as it was, as a record of that pull request. | This file is the current word. |

## Owner questions

The full numbered list, with these and the ones about the database, is in the pull request summary. The ones that came out of this review: whether the second "Deleted straight away" line should stay (question 4), and whether the id change is acceptable (question 8).

Two of them must be answered before this ships: question 3 (attendance still shows the real name of a person who keeps a profile, so an admin can tell the two kinds of delete apart) and question 4 (the second "Deleted straight away" line hints that something could depend on the person).

### Open owner decisions (not settled in code)

**Question 3, attendance name after a kept profile.**

- **Option A, accept it (today).** No code change. Cost: an admin can tell the two kinds of delete apart from an old lesson's attendance list, which the owner rule says must not happen. It is a known exception.
- **Option B, anonymise this account's attendance on every delete.** Every delete then looks the same ("Deleted student"). Cost: a new database change and changes wherever attendance reads the name; it changes what spec 06 STU-11 keeps on purpose; real names leave this account's history for people who keep a profile, and that is not reversible.

**Question 4, the second "Deleted straight away" line** ("{First}'s name, contact details and sign-in are deleted as well once nothing else in Kanvise depends on them").

- **Option A, keep the line.** Everyone sees it and it is true for everyone. Cost: it suggests something could depend on the person.
- **Option B, drop the line and say nothing about the profile.** Cost: the admin is no longer told that name, contact details and sign-in go too. The dialog text, its web test and the screenshots must be redone.

The two are linked: with option B on question 3, every delete looks the same and the line in question 4 can stay without a hint.
