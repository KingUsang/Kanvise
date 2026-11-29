# Build step 4b review: lessons, calendar, dashboard rows, student lessons

Branch `redesign/04b-lessons` (local only, from origin/staging 064e4e4). Screenshots: `docs/design/screenshots/04b-lessons/` (README.md maps every image to a state ID, `compare/` has side by side images with Bobbin). Design notes: `.agents/tasks/task-redesign-04b-lessons/design.md`.

## Do not release before step 5

Join classroom and join links stay hidden until step 5. With step 4 alone, a tutor can schedule, move and cancel lessons but cannot open the classroom from the new pages, a student without an account has no way in, and no scheduled or rescheduled email goes out. Ended lessons stay on **Awaiting summary** because Write summary is step 6. Merge to staging is fine. Do not turn this on for real lessons until step 5 ships. The old pages (`/dashboard/classes`, `/dashboard/schedule/[id]`) still reach the classroom by URL.

## Verification (exact results, after the review round)

| Check | Result | Log (`final/`) |
|---|---|---|
| web lint | exit 0, 0 errors, 223 warnings (baseline 223) | fixreview2-web-lint.log |
| web type-check | pass | fixreview2-web-tc.log |
| web tests | 205 files, 1910 tests passed (baseline 188 files, 1581 tests) | fixreview2-web-test.log |
| api tests | 163 files, 1886 tests passed (baseline 159 files, 1789 tests) | fixreview2-api-test.log |
| api build | pass | fixreview2-api-build.log |
| web build (dummy `NEXT_PUBLIC_*`, no preview flag) | pass | fixreview2-web-build.log |
| SQL harness (PGlite, `--all`) | 28 PASS, 0 FAIL (baseline 27); includes `lessons_model.sql` (131 assertions) | fixreview2-sql-harness.log |
| libpg-query | migration and test parse, every plpgsql body ok | fixreview2-libpg-query.log |

The run before the review round is in `feat006-*.log`.

CI is the first run on real Postgres 15. The SQL tests are CI only, run here on PGlite.

## Review round (semantic review fixes)

A semantic review of the 4b code found nine defects. All are fixed on this branch in one added commit. Each has a test that fails when its fix is taken out (checked by reverting fixes in the migration one at a time and rerunning the SQL harness).

| # | Defect | Fix |
|---|---|---|
| 1 | Erasing a lesson's only student made it an "older lesson" visible to the whole course | New `live_classes.students_managed` (default false, so existing rows stay older lessons). `schedule_lessons` and `set_lesson_students` set it. `lessons.ts`, `student-lessons.ts` and `dashboard-lessons.ts` read the flag, not "no rows". The migration is edited in place (unmerged, unapplied) and its rollback header drops the column |
| 2 | "This and following" cancel and move crossed tutors | A tutor changes only their own later lessons. The others are left alone and counted. `cancel_lessons` and `reschedule_lessons` return `skipped`, the API passes it on, and the toast and message say how many were left. Admins still change all |
| 3 | Cancel returned 500 on a malformed JSON body | The parse is inside the `try`. It now answers 400 `VALIDATION_ERROR` (field `body`). Test with `{oops` |
| 4 | Deviation rows said resolved while old code remained | Superseded in review round 2: DEV-LVC-014, 017 and 018 are back to their staging text (this file only closes rows). Only DEV-LVC-015 is closed. No rows added or reworded |
| 5 | `set_lesson_students` comment said "not started" | Not held lessons stay editable, like Reschedule. The comment now says so. A live, completed or cancelled lesson is still refused. Test added |
| 6 | `/clashes` accepted any student id | Ids are intersected with the enrolled students of the course the caller reached |
| 7 | Student filter sent up to 1000 ids in one `.in()` | Ids go in groups of 100 and the groups are merged and sorted. The 1000 id cap is gone (the lookup still stops at 5000 lessons). Test with 250 lessons |
| 8 | Series rule stale after a "following" move | `reschedule_lessons` updates `lesson_series` (start time, zone, length, weekdays shifted by the day change) when no lesson was skipped |
| 9 | Tests would not catch 1 and 2 | `lessons_model.sql` grows from 104 to 126 assertions (131 after review round 2): erased only student, two tutor series cancel and move, a move across a London clock change, Not held `set_lesson_students`, Undo after Cancel them and archive |

Notes:
- `set_lesson_students` also sets `students_managed`, which the review did not list. Without it, setting the students of an older lesson would leave it reading as "whole course".
- The series rule is not changed when a tutor's move skipped lessons, because the rule would then fit only some of them. A "following" move from the middle of a series rewrites the rule for the whole series while earlier lessons keep their old time. Nothing reads the rule yet (I32).
- The clock change test uses next March, worked out from `now()`, so it does not go stale. It moves the series 8 days and an hour so that a UTC based shift would fail.
- Revert check: taking out the schedule flag, the set students flag, either tutor filter, the series update, the Not held guard, the Undo course check or the wall clock shift each makes the harness fail.

## Checks run in this review

- **Screenshots:** 78 states across the four roles at 360, 768 and 1280 (234 images). Horizontal overflow: none on any page at any width (`checks.log`).
- **axe-core** (wcag2a, 2aa, 21aa, 22aa, best-practice) on 176 preview states at 360 and 1280. Found and fixed in 4b files: tabs on the Lessons list pointed `aria-controls` at panels that did not exist; the New lesson review list had buttons directly inside the definition list; the selected weekday chip text had no colour class (dark text on dark blue, contrast 1.37). Remaining, listed below as issues: no level-one heading in loading and error states, and one low contrast loading skeleton.
- **Keyboard pass** on the wizard (steps 1 to 3), Reschedule and Cancel at 360 and 1280: focus moves into the dialog on open, 40 Tab presses never leave it, every control is reachable. The Escape and Back gesture closing could not be shown in the previews, because they pass a no-op close handler. The shared dialog (`dialog.back.test.tsx`, `dialog.stack.test.tsx`) tests both, and the lesson dialogs use that dialog.
- **Tap targets** (44 px) measured on every preview at all three widths. Fixed: Lessons tab All (42 wide), Open calendar link on the dashboard, wizard and Reschedule radios squeezed to 13 px wide on phones. Left, listed: dashboard week day buttons are 36 wide by 68 high at 360 (seven columns), setup row **View** links are 35 x 44 (step 2 file), the desktop sidebar rows are 36 high at 1280 (step 1 shell). Lesson links on dashboard rows measure 24 px high, but the whole row is the target (`after:absolute after:inset-0`).
- **Hidden-link audit:** the preview states (352 page loads), the code (grep) and tests found none of Join classroom, join links, Before this lesson, Write summary, Kavi, Links to send, DB-09 Live lessons. One hit: the setup row **Schedule your first lesson** said "your student gets their join link". Changed to "so your student can see it", with a test. Tests that keep the others hidden: `student-lessons.test.tsx`, `lessons-preview.test.tsx`, `calendar-preview.test.tsx`, `student-preview.test.tsx`, `setup-checklist.test.ts`.

## Known differences from the spec

| Spec | What shipped | Why |
|---|---|---|
| 05 LW-2 tutor clash warns, never blocks | A warning only. The database rule `live_classes_tutor_time_no_overlap` gets one more condition (`tutor_overlap_allowed`) so lessons made by the new commands may overlap. Lessons from the old routes keep the block | Code against docs, owner decision 1 |
| 05 LW-3, LP-03, LP-04, 18 emails for scheduled, rescheduled, cancelled | Only the cancellation notice, sent five minutes after the cancel so Undo can stop it. Wording says Kanvise does not email the time yet | Emails carry the join link (step 5). Templates missing |
| 02 setup row text "your student gets their join link" | "so your student can see it" | The join link is hidden. Spec 02 line 260 not edited (read only) |
| DM-06 store the seven statuses | The eight stored statuses stay. The new words are worked out when read. Nothing marks Not held, so it shows when a scheduled lesson's end has passed | Classroom and jobs depend on the stored values. Stored in step 5 |
| DM-06 recurrence and zone on the lesson, series rule table | New `lesson_series` table, `live_classes.timezone`, `series_id` | `class_timetable_slots` needs a published slot and a unique index per weekday and time |
| 05 lesson students | New `lesson_students`. Older lessons (`students_managed` false) have no rows and fall back to the course's students for display (I5) | A backfill would guess |
| 05 LW-3 student time zone rows, daylight saving notice | Not built (I8) | Options carry no student zone |
| 05 LP-01 Duplicate, LP-02 Mark as cancelled, two date-time pickers | Not built (I9, I10, I11) | Size |
| 05 LP-01 tabs Summary, Session, Share, Homework card, Write summary, Kavi | Hidden | Steps 5, 6, 10 and homework |
| 03 DB-05 Links to send, Lesson summaries to write; DB-06 Needs work twice; DB-09 Live lessons | Hidden | Join links, summaries |
| 03 "Not now" saves with a Why not? answer | Hides the card for this visit only (I19) | Needs a table |
| 09 SA-04 and SA-05 Join, Add to calendar, Let Michael know chips, Before this lesson, Summary, Recording, Report a concern | Hidden or not built (I24) | Steps 5, 6 and homework |
| 09 SA-05 student time zone | Browser time zone (I23) | `/dashboard/student` returns no zone |

## Calendar differences (05 CAL-01 to CAL-09)

Built the Bobbin way, as the owner preferred: a month grid with the selected day's lessons below and an **All lessons** link.
- **CAL-01:** month only. No Day or Week switch, no Filter menu or chips, no Change timezone link (the line reads "Times in Lagos time (GMT+1)."), no remembered last view. Month and day are in the URL (`?month=2037-03&day=2037-03-04`). Today has the orange outline.
- **CAL-02, CAL-03, CAL-07:** Week and Day time grids, drag to move and the keyboard move are not built. Reschedule is on the lesson page.
- **CAL-04:** cells list up to two lessons with **+n more** from the sm breakpoint. Phones show a dot. A click selects the day (spec: opens Day view).
- **CAL-05:** no popover. **Schedule a lesson on this day** opens the wizard with that date (next whole hour when today, otherwise 09:00).
- **CAL-08:** loading keeps the grid and says "Loading lessons…". Error and stale notice built. Offline disables New lesson and says why.
- **CAL-09:** phones use the same month grid and day list, not the Agenda view.
- Cancelled lessons show in the day list (struck through, Cancelled chip) and are not counted in the grid.
- Old timetable page: still has the 07:00 to 23:00 grid (DEV-LVC-016 stays open).

## Bobbin differences (`compare/`)

| Image | What differs |
|---|---|
| `lessons-list` | Bobbin tabs: All, Planned, Awaiting report, Awaiting approval, Complete, Canceled, Canceled (chargeable). Kanvise: All, Upcoming, Awaiting summary, Not held, Missed, Complete, Cancelled, with counts. No approval or chargeable states (decisions 13a, 00). Kanvise adds a course swatch, a search box and the Students avatars with a count |
| `lessons-list-default`, `lessons-filters` | Same filter button. Kanvise filters: Student, Course, Tutor (admins), Date range |
| `wizard-step-1` to `3` | Same three steps. Kanvise adds course plan topic chips, repeat up to 52, the clash warning and a note on what students do not get yet |
| `lesson-page`, `lesson-page-plan`, `lesson-page-notes` | Bobbin has a Session tab, Insights and Share, and a Join button. Kanvise shows Lesson plan and Notes only, plus Activity. Join is hidden |
| `calendar-month`, `calendar-tutor` | Bobbin has Day, Week and Month, and filters. Kanvise has Month with the day list below |
| `dashboard-tutor` | Compared on Today and This week. Kanvise has no Join on rows |
| `student-home`, `student-lesson` | Bobbin's student app is a phone home with Upcoming cards, and the join link page. Kanvise has a greeting, next lesson and Coming up, with no Join button |

## Rollback per migration

Roll the code back first (deploy the previous API and web), then the database. Each migration has its own plan in its header.

| Migration | Rollback |
|---|---|
| `20261209090000_lessons_model.sql` | Drop the 13 functions listed in the header (`schedule_lessons`, `reschedule_lessons`, `cancel_lessons`, `cancel_lessons_by_ids`, `cancel_course_lessons`, `restore_lessons`, `set_lesson_students`, `set_lesson_tutor`, `save_lesson_notes`, `erase_student_lesson_data`, `lesson_clashes`, `lesson_occurrences`, `lesson_actor_role`). Drop `lesson_notes`, `lesson_activity`, `lesson_students`, `lesson_series`, and the added `live_classes` columns (including `students_managed`). Put the old overlap rule back (cancel or move overlapping lessons first or it fails). Export `lesson_students` and `lesson_notes` first, because lessons made with them lose their students and notes |

Only one migration shipped (the optional second one was not needed).

## Owner questions

1. **Tutor clashes.** Shipped as a warning (spec) with the database block kept for old routes. Keep it, or restore the block everywhere?
2. **Emails before step 5.** Only the cancellation notice goes out. Accept, or hold lessons back from students until step 5?
3. **Setup row wording.** Spec 02 line 260 says the student gets their join link. Update the spec, or keep the row as now until step 5?
4. **Calendar.** Keep the month only view for now, or schedule Week and Day (CAL-02, CAL-03) into a later step?
5. **Issues.** Which of I1 to I32 in `pr-summary.md` should I apply?

## Review round 2

| # | Defect | Fix |
|---|---|---|
| 1 | Cancelling an older lesson (`students_managed` false) queued no cancellation notice, so enrolled students were not told | `cancel_lessons_by_ids` now queues the job for such a lesson with the old payload (`courseId`, no `studentIds`). The runner calls `notifyClassCancelled`, which resolves the course's enrolled students when `studentIds` is absent (`triggers.ts` line 94, tested in `triggers.test.ts`). A managed lesson still sends `studentIds`, and one with nobody left sends nothing. `lessons_model.sql` grows from 126 to 131 assertions: the older lesson's job has the course, no `studentIds`, the reason, pending and five minutes out. Reverting the condition makes assertion 129 fail (checked) |
| 2 | Deviation rows 014, 017, 018 edited while still open | Restored to the exact `origin/staging` text. DEV-LVC-015 stays closed (its old tabs are in the unrouted `ClassesWorkspace`). No row added or reworded |

What stays true about the old composer files (recorded here, not in `docs/deviations.md`): `ClassSessionComposer` is still in the tree and still opens from the Class workspace page (`/dashboard/classes/[id]`, `class-workspace-client.tsx`), and it still turns failed lookups into empty lists (DEV-LVC-014, 021). `ClassesWorkspace` (`schedule/classes-workspace.tsx`) is no longer routed, but its file remains and keeps the fail-open tutor list and prerequisite handling (DEV-LVC-017, 018). Rows 014, 017 and 018 therefore stay open until I18 deletes those files.

Review findings 3 and 4 are already listed and left as they are: student clashes ignore older lessons (I5, which has the student clash caveat) and the series rule rewritten from a mid-series move (I32).
