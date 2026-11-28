# Step 3 design and wording review

Reviewed against the Bobbin atlas (`bobbin-appatlas`, refreshed to c49a8fb) and specs 06-students, 19-tutors-and-team, 12-settings-and-team, 09-student-app, 16-responsive and 00-decisions sections 13 and 13a. Every screenshot here was retaken after the fixes below. How they were made is in README.md. Side-by-sides are in `compare/`, named after the "Checked against Bobbin" lists.

No real staging login was reachable from the sandbox, so every shot comes from the design preview pages with sample data. Nothing was created in Bobbin.

## Method

- Looked at each shot at 360, 768 and 1280 px, and at Bobbin's matching shot side by side.
- Ran a script over every shot's page at 360 px: horizontal overflow (`scrollWidth` over `clientWidth`) and the height and width of every link, button, input and switch. Target: 44px.
- Grepped the people, settings and student components for banned words (learner, live class, observer, guardian, waiting room) and em dashes. None found.

## Findings and fixes

| Screen | Issue | Status |
| --- | --- | --- |
| Student page (STU-05) at 360 | The page was 421px wide. The one-column grid had no column size, so the Next lesson card's long title pushed the grid wider than the phone and every card ran off the right edge. | Fixed: the grid column is `minmax(0, 1fr)` (e2b511c). Overflow is now 0 on all 83 pages checked. |
| Student page, tutor page, Settings, Import | Tap targets under 44px: Show details 36px, Fix row 32px, course links 24px, Clear timezone and Show password 36px, Report a problem 40px, text inputs 42px, link buttons 28px wide. | Fixed to 44px (e2b511c). A shared `fieldControlClassName` now has `min-h-11`, so every input in the app is 44px tall. |
| Settings switches | 28px tall. | Fixed with a 44px tap area around the visible switch (aaf87fb). The switch itself is still 48x28, as in Bobbin. |
| Settings subject chips (How you teach) | The remove cross is 24px. | The tap area is 48px through an invisible extension (e2b511c). The cross stays small so the chip looks the same. |
| Settings header at 1280 | "Jump to" wrapped onto two lines. | Fixed (Jump to stays on one line). |
| Students list at 360 | The search field was cut to "Search by name or e…" and the list menu dropped onto its own row. | Fixed: search takes the full row on phones, Filter and the menu sit below it. |
| Import check at 360 | The table scrolls sideways inside its card, so the Problem column is out of view until you scroll. | Left. A row-by-row card layout is the better phone answer, but it is a larger change. See "Too large for this step". |
| Edit goal, Edit contact, Edit note | Link buttons are 44px tall and now 44px wide. | Fixed. |
| Tutors list, tutor page | Email links and course links in running text are 20 to 24px tall. | Left. They are inline in a line of text, which WCAG 2.2 excepts: "The target is in a sentence or its size is otherwise constrained by the line-height of non-target text" ([W3C, Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)). |
| Dashboard day buttons (db-02, db-05 shots) | 36px wide. | Not from this step (step 2, 56px tall). Left. |
| Dialog close button | Shows a focus ring in the shots because dialogs focus the close button first. | Expected. Same primitive as step 1. |
| Student pages in the production build | React hydration warning (#418) in the browser console for the Me page and the welcome page. The page renders the same text after hydration. Not seen on staff pages. | Not fixed. Probably times or dates formatted from the browser's timezone. Open for the next pass; the preview pages are the only place it was seen. |

Checked and fine: page titles 24/30px bold, 4px spacing rhythm, orange only on the active nav bar, indigo primary buttons, destructive buttons in red (Remove and reassign), no horizontal scroll at 360 px on any of the 83 pages (768 and 1280 were checked by eye), bottom bar never covers content.

## Wording

| Check | Result |
| --- | --- |
| Banned words (learner, live class, report, observer, parent, guardian, class, session, assignment) | None in the new or changed components. |
| Spec copy | Kept as written ("Search by name or email…", "Invite not accepted", "Stop teaching", "Set your password", "This invitation has expired. Ask {tutor} to send a new one."). |
| Kavi on the student welcome | Fixed text, no jokes, says what happens next. |
| Replaces wording on Add tutor (D-04) | Not present. |
| Plurals | "1 student", "2 students", "1 course" use the shared helpers. |
| Em dashes | None in new or changed files. |

## Known differences from Bobbin

| Area | Bobbin | Kanvise | Why |
| --- | --- | --- | --- |
| Students | Client is a required concept; last name required; consent ticked on the Add dialog by default | No clients; one name is enough; consent starts unticked | 06 STU-03. Consent should be an explicit act. |
| Students, Tutors | Import button, sample student and sample tutor banners | Students has Import a list; Tutors has no import; no sample banners | 06 and 19. The sample course is a later step. |
| Student page | Tabs Summary, Progress reports, Lessons, Attendance | One tab, Summary | The other tabs need lessons, summaries and attendance (steps 4 to 6). Hidden, not disabled. |
| Tutors list | Name, courses, status | Adds courses with swatches and an All, Active, Invited, Removed chip row with counts | 19 TM-01. The This week and Summaries overdue columns wait for steps 4 to 6. |
| Tutor page | Actions menu with Edit | Summary tab only; no Lessons, Summaries, Attendance, Upcoming lessons | Same reason. |
| Team | Admin and tutor roles on one list | Team lists admins only; teaching is a switch ("Teaches too") | 19 TM-07, TM-10. An admin never gets "Remove from agency" from Tutors; Stop teaching replaces it. |
| Settings | Left list of sections with Reports, Emails, Safeguarding, AI content style, Billing | Groups PERSONAL, LESSONS, ACCOUNT. Billing, Notifications and Kavi are hidden | 12. Approvals are out of scope; the summary has fixed sections. Later steps own the rest. |
| Settings Lessons | "Start a lesson before students join their tutor", "Apply to existing recordings" | Not copied | Kanvise has no admit step. Apply to existing needs recordings (step 5). |
| Settings search | Results card with a count | Results card with Section > Card breadcrumb and a 2 second highlight | Matches Bobbin's capture; the highlight is added so the found row is easy to spot. |
| Student app | Bobbin's student side is not in the atlas. | Home with Next lesson and To do; Me with profile, timezone, email, password, switches, Your tutors, install and Help | 09. Compared only with Bobbin's phone app home (greeting, date, upcoming) and the join link line. |
| Student email change | Not captured | Link to the new address; old address gets a notice | Needs "Secure email change" off in hosted Supabase, see pr-summary. |

## Owner questions

1. **Import on phones.** Rows scroll sideways inside the card. Should the phone version show one card per row with the problem under the name?
2. **Hydration warning on student pages.** Worth a pass in the next step, which touches the same screens.
3. **Second tutor for the same student.** A student already on Kanvise cannot be attached to a second tutor's record, because a sign-in has one account. Same for tutors who join a second agency. The fix is in the data model (spec 20), not in these screens. Needs a decision on when.
