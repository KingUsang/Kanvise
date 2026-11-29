# Build step 4a review: courses, plan, resources, student courses

Branch `redesign/04a-courses` (local only). Screenshots: `docs/design/screenshots/04a-courses/` (README.md maps every image to a state ID). Side by side images with Bobbin: `compare/` in that folder.

## Verification (exact results)

| Check | Result | Log (`final/`) |
|---|---|---|
| web lint | exit 0, 0 errors, 223 warnings (baseline 219; the new warnings are the same kinds as before) | feat008-web-lint.log |
| web type-check | pass | feat008-web-tc.log |
| web tests | 188 files, 1537 tests passed (baseline 167 files, 1025 tests) | feat008-web-test.log |
| api tests | 159 files, 1716 tests passed (baseline 150 files, 1380 tests) | feat008-api-test.log |
| api build | pass | feat008-api-build.log |
| web build (dummy `NEXT_PUBLIC_*`) | pass | feat008-web-build.log |
| SQL harness (PGlite, `--all`, 116 migrations) | 25 files PASS, 0 FAIL; includes `course_plans.sql` (96 assertions) | feat008-sql-harness.log |

CI is the first run on real Postgres 15. `origin/staging` had not moved since edf3d54 at the final fetch, so there was nothing to merge, and PR #84 (migration `20261205090000_erase_student_data_scoped.sql`) had not landed. The 4a migrations all sort after 20261205090000, so they stay in order when #84 lands.

## Rollback per migration (each file has it in its header)

| Migration | Rollback |
|---|---|
| 20261206090000_courses_product_model.sql | Deploy the previous API and web first. Delete product courses (`DELETE FROM courses WHERE kind = 'course'`, before dropping `kind`), then drop `sample_dismissed_at`, the `uq_admin_import_course_enrolment` index and the other additions listed in the header. |
| 20261206090100_pending_course_enrolments.sql | Drop `attach_students_to_course`, delete `pending_student_enrolments` rows with a `course_id`, drop the index and `one_target` constraint, restore NOT NULL. |
| 20261206090150_product_course_commands.sql | Drop the five functions listed in the header. Stores nothing. |
| 20261207090000_course_plans.sql | Drop the functions and plan tables listed in the header. Deletes plans, statuses, history and proposals made after the migration. |
| 20261208090000_resources_library.sql | Drop the functions and `course_resources`, remove files that have no course, restore NOT NULL on `notes.course_id`. Files attached to a second course lose that attachment. |

Roll code back before the database.

## Design review

- Spacing, type, colour and tap targets follow the step 1 tokens. Checked at 360, 768 and 1280 on every state in the README: no horizontal overflow on the student states (scripted), the wizard footer (Back, Continue) stays visible at 360 and 1280 in the screenshots.
- Status is never colour alone: plan chips carry a word and a tick, the progress bar has a text line ("1 of 5 topics covered").
- Course colours: 11, three added (rose, cyan, lime) and contrast-checked at 4.99 or more on white.
- axe-core (wcag2a, wcag2aa, wcag21aa, best-practice) on 30 states at 360 and 1280 (wizard CW-1 to CW-3 with errors and discard, list, course page, plan tab, one-to-one plan, removal confirm, Review changes sheet, copy dialog, edit, delete, add tutors, resources dialogs, tutor and independent variants): 1 finding, the hidden file input in the Upload files dialog had no name. Fixed (`aria-label="Choose files"`, `resource-dialogs.tsx`). After the fix there are no other findings.
- Keyboard: Tab through the wizard People step, the Review changes sheet, the plan tab and Upload files: 40 stops each, every stop shows a focus ring, focus never leaves an open dialog.
- Loading states: skeletons show after 300 ms and never flash on fast loads (CRS-03 spinner state `crs-03-spinner` covers the first 300 ms).

## Wording review

Plain words per 00 section 13a. No em dash on any preview page (scripted check on 30 states at two widths, and on the student states). Wording about existing accounts stays neutral; the wording check did not find a screen that says whether an email already has an account (review by reading the preview states and the course dialogs' copy). Status words for students are Taught and Knows it; "Needs work" is tutor only (tests assert it never reaches a student API body).

## Hidden-link audit

Lessons, calendar, Homework and Quizzes tabs, Join classroom and join links, the lesson starting check, the lesson rows on the dashboard and setup, the phone bar Lessons tab and Kavi are left out, not disabled.

- Grep of `components/dashboard/courses`, `components/dashboard/resources`, `components/student` and the student routes finds no `href` to a lesson, calendar, homework, quiz, join or Kavi path.
- Playwright (`.scratch/c4/axe.mjs`) read every link `href` inside `main` and dialogs on 30 states at 360 and 1280: no href matches lesson, homework, quiz, join, kavi or calendar.
- Tests assert the course page has only Summary, Course plan and Resources tabs on both tabs, trials, archived and the sample (`course-page-view.test.tsx`) and that student shells show no Lessons item.
- Words that do appear are explanation text only: the plan card says "Lessons, summaries, homework and quizzes tick them off", Delete course's reason says "Lessons on this course have been taught", and the tutor-only status "Needs work". None is a control or link.
- Not changed by 4a: the step 1 sidebar still lists Calendar, Timetable, Homework, Quizzes and Question banks as "transitional" entries (`web/src/config/dashboard-navigation.ts`). They are visible in the preview frame. Hiding them is an owner decision (see questions).

## Known differences from the specs

- No Next lesson column on the course list and no Latest lessons table on Summary (4b).
- No `ended_at` on tutor assignments and no `removed_at` on course students (DM-03): removal leaves no history row.
- Archiving a course with future lessons is refused with the count; "Cancel them and archive" needs 4b.
- A tutor with lessons still to teach cannot be removed from a course (409 `TUTOR_HAS_LESSONS`).
- Plan export: Download as PDF opens the browser print dialog with a print stylesheet; no PDF library.
- The shared files of a deleted course keep their stored objects until the upload sweep (FEAT-006).
- Student pages: groups are by agency (account) name, since a student account belongs to one agency.
- `web/e2e/independent-tutor-journey.spec.ts` (staging only) clicks "Schedule live class" on the old classes pages. Those pages are unchanged and still reachable by URL, so the spec was not edited. It cannot run here (needs staging).
- Student Me page small targets (Push and Email reminders switches 28px, Upload photo and Save changes 40px from the `sm` breakpoint, Reset password link 20px) are not changed. The switch and Save footer are shared with the dashboard Settings page (step 3, `setting-controls.tsx`), so a fix changes other screens. At 360 px the buttons are already 44px.
- `docs/deviations.md`: no row is closed. None of the open rows (DEV-DOM-004 terminology, DEV-DB-010) is fully fixed by this work.

## Differences from Bobbin (screenshots in `compare/`)

- Course list: Bobbin tutor view is a table with colour mark, Tutor and Students; Kanvise adds plan progress and no Export join links button (links live on lessons, 4b). Source: `15-tutor-role/tutor-courses--default.png`.
- Wizard: same three parts and 11 colours. One-to-one picks a single student and offers Add another student; Bobbin always shows checkboxes (`04-courses/new-course--step-2-roster.png`).
- Course page: Bobbin has New lesson and a Lessons tab; both absent. Course plan: Bobbin's "Browse plans" template library is replaced by Copy plan from another course and Start blank (`tutor-course-plan-browse.png`, `tutor-course-plan-describe.png`). No AI drafting.
- Bobbin's green Complete chip is neutral with a tick (01 SH-15).
- Resources: folders, sharing to courses and soft delete with restore are the spec's; Bobbin's filters (type, visibility, dates) are not built.
- The preview pages render the step 1 shell with sample data, so sidebars show the sample account, not Bobbin's.

## Performance

Preview pages use fixtures, so timings are of the front end only. Skeletons render on first paint and the 300 ms spinner rule is covered by `crs-03-spinner`. Real API timings need staging.

## Owner questions

1. Hide the transitional Calendar, Timetable, Homework, Quizzes and Question banks sidebar entries now, or keep them until 4b and step 7?
2. Switches and Save changes at 40px on desktop: raise the shared Settings controls to 44px everywhere (touches step 3 screens)?
3. Run the duplicate check query for `admin_import` enrolments before the first 4a migration reaches a database with data (pr-summary, Owner actions).
4. After PR #84 merges, wire `erase_student_course_data` into the erase function.
5. The "Create another account" teaching capability gap and the tutor name on student Home wait for 4b.
