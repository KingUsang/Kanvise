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
| Attendance rows after a delete | Decided (owner, question 3 option B): every delete anonymises this account's attendance for the student, so a kept profile and a cleared one both read "Deleted student" in this account's lesson attendance lists. Only this account's rows are marked. | Built in `20261205120000_erase_student_data_anonymise_attendance.sql`. Spec 06 STU-11 says what is kept. |
| Superseded: the fix-second-invitations note | The table "Neutral wording" and "Known differences that are not fixed" in `docs/design/screenshots/fix-second-invitations/REVIEW.md` say a student's data "can't be deleted from here" and that the delete is blocked for a person in other accounts (in the code, the `STUDENT_NOT_DELETABLE` answer and the preview's `blocked` flag), and that an unjoined student's email cannot be edited. This change replaces that behaviour: the block, the flag and the answer are gone, and the email can be corrected. The older file is left as it was, as a record of that pull request. | This file is the current word. |

## Owner questions

The full numbered list, with these and the ones about the database, is in the pull request summary. The ones that came out of this review: whether the second "Deleted straight away" line should stay (question 4), and whether the id change is acceptable (question 8).

Questions 3 and 4 are decided: question 3 is option B (anonymise this account's attendance on every delete, built), question 4 is option A (the second "Deleted straight away" line stays, because every delete now looks the same).

### Owner decisions on questions 3 and 4

**Question 3, attendance name after a kept profile: option B.** Every delete marks this account's attendance rows for the student as anonymised, whether or not the person keeps a profile. Lesson attendance lists show "Deleted student" for them. Other accounts' attendance and the kept profile are untouched. Cost accepted: real names leave this account's history for people who keep a profile, and that cannot be undone.

**Question 4, the second "Deleted straight away" line: option A.** The line stays: "{First}'s name, contact details and sign-in are deleted as well once nothing else in Kanvise depends on them." It is true for everyone and hints at nothing now. No dialog change, no new screenshots.

## Appendix: review fixes and test detail moved from the pull request summary

These sections were in the pull request summary. GitHub limits a pull request body to 65,536 characters, so the detail lives here. Each heading is shown one level lower. They record the review as it happened: where they call question 3 or 4 open, see "Owner decisions on questions 3 and 4" above for the answers.

#### Review v1 fixes

Follow-up to the semantic review `2026-11-29-012705-review.md` (NEEDS_CHANGES). All five issues are handled. Issue 3 stays an open owner question.

| # | Issue | What was done |
|---|---|---|
| 1 | Avatar count differs by case (confirmed) | **Fixed.** `erase_student_data` no longer puts `avatar_configs` in `counts` or in the stored `student_data_deletions.counts`, in either case. The avatar is still deleted when the profile is cleared and kept otherwise. The API also filters `avatar_configs` out of the counts it returns, so the response is the same even from an older function. Edited in place in the unshipped migration `20261205090000_erase_student_data_scoped.sql` (header comment updated; no other migration touched). Changed assertions in `erase_student_scoped.sql`: "P: the avatar count in the answer is 0" and "R: the avatar count in the answer is 1" encoded the leak, and are now "the answer has no `avatar_configs` key" for P and for R; "the counts hold all 17 tables" is now "the 16 account-scoped tables, not the shared avatar". No other assertion was changed. |
| 2 | Legacy phone blocks Me saves (likely) | **Fixed.** `student-me-view.tsx` compares the phone with the stored value (trimmed). When it is unchanged, the phone is not checked and not sent, so a stored number that fails `^\+[1-9]\d{6,14}$` no longer blocks a new name or timezone. When the student changes it, the same check and the same send as before apply. `student-me.tsx` leaves the key out of the request when it is unchanged. The API is unchanged and still strict: a phone that is sent must pass. Changed test: "saves a changed name and timezone" expected `phone: '+2348012345678'` in the save call, which was the always-send behaviour; it now expects no `phone` key (and asserts that the key is absent). |
| 3 | Attendance name shows the other-account case (confirmed) | **Not changed. Open owner question 3 (with 4), to be answered before shipping.** It is in "Known, not fixed" and "Questions for the owner" above and in the screenshot `REVIEW.md`. No small safe fix exists: both options (anonymise this account's attendance on every delete, or keep real names on every delete) change what spec 06 STU-11 keeps on purpose. |
| 4 | `UNSCOPED_TABLE` guard only string-checked (confirmed) | **Fixed with a behavioural test against the real function, no copy.** In `erase_student_scoped.sql` the test renames `student_notes.school_id` (the first table in the list), calls the real `erase_student_data` for a found student and expects `P0001` with `UNSCOPED_TABLE: student_notes` (`throws_ok`), renames the column back, then checks the student's notes are all still there. It runs in the PGlite harness and uses only `throws_ok` and `is`, which the other test files already use, so real pgTAP can run it as it is (the file runs in one transaction that rolls back). The text check is kept as well. Plan 69 to 71. Limit: the test covers the guard on the first table in the list only, by design (every table goes through the same branch). **Changed in review v2:** the test now renames the column on the last table (`account_invitations`) and the "deleted nothing" check could not fail; see "Review v2 fixes". |
| 5 | Membership search has no order (likely) | **Fixed.** The three membership queries now order by `joined_at` descending then `person_id` (the order `global-search.ts` uses for the same embed) and cut at 200 instead of 50 (`MEMBER_QUERY_LIMIT`). The merge still sorts by first name and keeps eight. Limit that remains: with more than 200 membership-only matches on one field, the cut is by join date and not by name. That needs a name order across the embed, which I did not add because I cannot run it against real PostgREST here. |

Doc edits: `pr-summary.md` (this file) and `docs/design/screenshots/fix-student-details-and-deletion/REVIEW.md` (open question 3 and 4 stated as to be answered before shipping, question numbers corrected). No screenshot or preview changed: the Me preview already shows a conforming phone, and the delete dialog text is unchanged, so no shot was retaken and `README.md` stays accurate.

#### Tests added and mutation checks (review v1)

New tests: API 3 (`settings.test.ts`: delete response identical value for value when the function counts the avatar 1 versus 0; membership search order and limit. `student-settings.test.ts` domain: an update without `phone` leaves it out), web 2 (`student-me.test.tsx`: a stored phone that fails the rule still lets name and timezone save without sending or checking the phone; a changed phone is still checked, refused, then sent when fixed), SQL 2 (`erase_student_scoped.sql`: the `throws_ok` test and its "deleted nothing" check). One web test and the avatar assertions were changed as described above.

Mutation checks done by hand (the script copies the file, changes it, runs the tests, and always restores the copy; `git status` showed only the intended files afterwards):

| Change | Result |
|---|---|
| API: stop filtering `avatar_configs` out of the delete counts | "returns the same counts, value for value" fails |
| API: membership queries back to `.limit(50)` with no order | "cuts each membership search at a stable order and a limit" fails |
| API: only the limit back to 50 (order kept) | same test fails |
| API: only the order removed (limit kept) | same test fails |
| Web Me: always send `phone` (the old behaviour) | 2 fail ("saves a changed name and timezone", "saves a new name and timezone when the stored phone does not fit") |
| Web Me: always check the phone, even unchanged | 1 fails ("saves a new name and timezone when the stored phone does not fit") |
| Web Me: never check the phone | 2 fail ("refuses a phone number without a country code", "still checks a phone the student changes") |
| API domain: always handle `phone` even when absent | 5 fail, including "leaves the stored phone alone when the update does not mention it" |
| SQL: count the avatar only when the profile is cleared (the old body) | 3 fail (P and R "no avatar count", "16 account-scoped tables") |
| SQL: `RAISE EXCEPTION 'UNSCOPED_TABLE...'` changed to `RAISE NOTICE` (text still present) | the new behavioural test fails; the old text check still passed, which is the gap the review found |
| SQL: avatar deleted in every case | "P: the avatar is kept" fails |

Accepted limits: the web test mocks the save call, so it proves what the page sends, not what the server stores. The route tests mock the query builder, so the membership order and limit are checked as query calls, not against real PostgREST (the embed itself has the `global-search.ts` precedent). The SQL harness is PGlite, not Postgres 15 with real pgTAP; `ALTER TABLE ... RENAME COLUMN`, `throws_ok` and the error code `P0001` are standard in both.

#### Review v2 fixes

Follow-up to `2026-11-29-014335-review.md` (NEEDS_CHANGES). Issues 1 and 2 are owner decisions and were not touched in code. Issue 3 is fixed in the SQL test only.

| # | Issue | What was done |
|---|---|---|
| 1 | Attendance name shows the other-account case (confirmed, blocking) | **Open owner decision, no code change.** Stated at the top of this file ("Before shipping"), in question 3 above and in `docs/design/screenshots/fix-student-details-and-deletion/REVIEW.md`, each with the two options and the cost of each. |
| 2 | Second "Deleted straight away" line (likely) | **Open owner decision, no code change.** Same three places, question 4, linked to question 3. |
| 3 | "The refused erasure deleted nothing" cannot fail (confirmed, low) | **Fixed.** `erase_student_scoped.sql` renames `school_id` on `account_invitations`, the last table in the function's list, so the tables before it (notes, details, pending enrolments, enrolments, join-link offers, check-ins, Telegram, push, notifications, avatar) have already been deleted from when the guard fires. `throws_ok` now expects `P0001` and `UNSCOPED_TABLE: account_invitations`. After the column is renamed back, a new assertion counts the person's rows with `pg_temp.person_rows` for account A and expects all 10 tables still hold their row. The old assertion (only the notes) is replaced by this one, so the plan stays 71. Only `throws_ok`, `is` and `ALTER TABLE ... RENAME COLUMN` are used, valid in real pgTAP and Postgres 15. `person_rows` is only called after the rename back (a SQL function body is read when it runs). |

Why this assertion can fail now: a raise rolls back the statement, so rows deleted before the guard come back. The check therefore proves the guard raises (and is not caught or turned into a return) after real deletes have happened. If a later change makes the guard return an answer, or catch the error, the earlier deletes stay and the count drops.

Mutation checks by hand (copy the migration, change it, run `erase_student_scoped.sql` in the PGlite harness, restore the copy; `git status` showed only the test file afterwards):

| Change in the migration | Result |
|---|---|
| `RAISE EXCEPTION 'UNSCOPED_TABLE: %'` replaced by `RETURN jsonb_build_object('found', false, 'error', 'UNSCOPED_TABLE')` (no rollback) | The new assertion "the refused erasure left every table of the person untouched, also those before the guard" fails, together with the `throws_ok` and three later assertions that depend on the person's rows. 66 ok, 5 failed. |
| `RAISE EXCEPTION` replaced by `NULL` (guard removed) | The text check and the `throws_ok` fail (got 42703 `column "school_id" does not exist`, wanted P0001). 69 ok, 2 failed. |
| Unchanged migration | 71 of 71 pass. |

Harness after the change: `node run.mjs --repo /projects/sandbox/kanvise-student-scope --all` passes, 112 migrations, 21 files, `erase_student_scoped.sql` 71 assertions. Web and API checks were not rerun: only the SQL test and docs changed since the numbers in the next section (api 1443 in 150 files, web 1054 in 167 files, unchanged). Residual risk, unchanged from the review: the harness is PGlite, not Postgres 15 with real pgTAP, and the rename takes a lock on `account_invitations` until the file rolls back, which matters only under parallel `pg_prove` (the CI step passes no `-j`).

#### Tests (item 1)

Numbers against the baseline (edf3d54), from `baseline/run.sh` after item 1:

| Check | Baseline | After item 1 |
|---|---|---|
| web lint | 0 errors, 219 warnings | 0 errors, 219 warnings |
| web type-check | clean | clean |
| web tests | 1025 in 167 files | 1034 in 167 files |
| api tests | 1380 in 150 files | 1400 in 150 files |
| api build, web build | pass | pass |

Tests that encoded a rule removed here and were changed (none weakened; each replaced by stricter ones):
- `student-roster.test.ts` "leaves a joined student's email alone" (expected `EMAIL_LOCKED`) and "lets an admin change a joined student name, phone and goal" (expected the profile write) are replaced by the lock tests below.
- "never writes the shared profile of a student whose home is another account" used a joined student. It now uses an unjoined one (the known limit above); the joined variant is in the lock tests ("locks a joined student whose profile has another account as home").
- "rejects a rename that matches another student": its first request renamed a joined student; it now renames an unjoined one. The duplicate assertions are unchanged.
- `student-dialogs.test.tsx` "does not let a joined student email be changed from here" is replaced by the joined-dialog tests below.
- `student-me.test.tsx` "saves a changed name and timezone": the expected call now also carries `phone` (the field exists now). Same assertion otherwise.

New tests (net +20 in the API, +9 in web, after the replaced ones above are taken out):
- `api/src/routes/student-roster.test.ts`, "a joined student keeps their own details": each of first name, last name, email, email cleared, phone, timezone is refused with the same status, body and message for a joined student with and without another account (two fixtures that differ only in the other membership row), and nothing is written (no `user_profiles` update, no `student_details` write, no invitation change, no rpc, no email); the whole request is refused with a goal in it; bad values get 409 before validation; "This student" without a first name; stored values sent back with different case and spacing are accepted, write no profile and save the goal; goal-only saves; a joined student whose home is another account is locked the same way; no other-account words in the answer. "A student who has not joined can still be edited": invited and no-email students write their profile.
- `api/src/domain/student-settings.test.ts` (3) and `api/src/routes/student-settings.test.ts` (4): phone accepted and cleaned, cleared when empty, refused without a country code (roster wording), returned by GET and PATCH and selected from the database.
- `web/.../student-dialogs.test.tsx` (6 new, 1 replaced): joined dialog (note, values, all fields disabled, only a Close button, no Clear timezone, no other-account words), Enter does nothing, "This student" fallback, same text for every joined student, a 409 shows in the error box, unjoined students keep editable fields and Save.
- `web/.../student-me.test.tsx` (4 new): phone shown with its hint and saved, cleared, shown empty and addable, refused without a country code.

Mutation checks done by hand (change the code, run the tests, see them fail, restore; the restored file was compared byte for byte with the saved copy):

| Change | Result |
|---|---|
| Remove the lock check in the PATCH handler | 10 roster tests fail (all six field cases, whole-request, bad values, "This student", other-home) |
| Drop the `!joined` guard around the profile write | "accepts the stored values sent back unchanged, writes nothing to the profile" fails |
| Lock only when the profile belongs to this account (a lock that depends on where the person is) | "locks a joined student whose profile has another account as home" fails |
| Dialog: `readOnly={false}` | "shows the calm note, the current values read-only and only a Close button" fails |
| Me: leave `phone` out of the save call | 3 Me tests fail |
| Me: skip the phone check | "refuses a phone number without a country code" fails |

The "lock only students with no other account" leak cannot be written as a code change that reads other memberships, because the code never reads them; the two fixtures in the tests (with and without a second membership row) prove the answers are identical and would catch any such read changing the reply.

#### Tests (item 3)

Numbers from `baseline/run.sh` (logs in `.scratch/student-scope/f4`):

| Check | Baseline | After item 2 | After item 3 |
|---|---|---|---|
| web lint | 0 errors, 219 warnings | 0 errors, 219 warnings | 0 errors, 219 warnings |
| web type-check | clean | clean | clean |
| web tests | 1025 in 167 files | 1035 in 167 files | 1042 in 167 files |
| api tests | 1380 in 150 files | 1410 in 150 files | 1440 in 150 files |
| api build, web build | pass | pass | pass |

Tests that encoded the removed rule and were changed (none weakened):
- `api/src/routes/student-roster.test.ts` "answers an address change the same way for a waiting person and an invited student this account owns" (expected 400 "Remove them and add them again to use a different email.") is replaced by the describe "correcting the email of a student who has not joined" (31 tests), which asserts the same status, keys and values for a free address and a held address in five starting situations.
- `web/.../student-dialogs.test.tsx` "locks the address of every student who has one and has not joined, with the same words" is replaced by five tests (email editable, no remove-and-add-again text, the new-invite line only when a link was sent and the address changed, saved student handed to the page, plain error).
- No test asserted `EMAIL_IN_USE`; the code path is gone and a test pins that a failed save is never reported as a known address.

New API tests (31, 1 removed): same status/keys/values for a free and a held address (five situations: link sent, never sent, no address yet, waiting with link sent, waiting never sent); failed email the same for both; invitation service unconfigured the same for both with nothing saved; none needed when no link is due; duplicate in this account refused alike for three kinds of row; in place (same id, old links revoked, one new link and email, revoke happens before the write); nothing sent when none had been sent; student with no address invited in both paths; no wait for a new address; a race on the address handled as held (no EMAIL_IN_USE); a failed plain edit is not reported as a known address; clearing refused for everyone; replace for a held address (profile never written, add flow called with the first course, one link, old row removed last); replace for a waiting row (cancel, not remove); other courses carried as waiting courses; notes moved; goal and consent moved; the new student's own details kept; a goal sent with the address saved on the new row; held record stays held (and a free address writes none); a held record is not a send; the old row is left alone when the add fails, when the notes cannot be moved, when the new row is not listed, and when the add returns the same row; no answer mentions whether the address is known; Remove still cancels a waiting row.
New web tests (8 in two files, 1 removed).

#### Mutation checks (change the code, run the tests, see them fail, restore, compare byte for byte)

API (`student-roster.test.ts`, 17 changes; each fails at least one test):
1. Drop the revoke of old links in place: 3 fail.
2. Always send a link, ignoring whether one had been sent: 4 fail.
3. Treat a never-sent student as sent: 4 fail.
4. Do not retire the old row: 3 fail.
5. Do not move notes and details: 3 fail.
6. Skip the look-up for a held address (always in place): 10 fail.
7. No fallback when the database refuses the address (23505): 1 fails.
8. Do not carry the other courses: 1 fails.
9. Do not hand the first course to the add flow: 2 fail.
10. Allow clearing the address: 1 fails.
11. Save the goal on the old id: 1 fails.
12. Retire the old row before adding the new one: 5 fail.
13. Do not check that the new row is listed: 1 fails.
14. Allow the new row to be the old row: 1 fails.
15. Do not check the invitation service before writing: 1 fails.
16. Bring back the old 400 rule: 24 fail.
17. Bring back `EMAIL_IN_USE` on a plain edit: 1 fails.

Web (`students` tests, 4 changes): the old lock hint back (2 fail), no new-invite line (1 fails), the line without the "invite was sent" condition (1 fails), no `router.replace` to the new id (2 fail).
