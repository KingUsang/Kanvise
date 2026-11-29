# Build step 4b screenshots: lessons, calendar, dashboard rows, student lessons

**Captured:** Chromium (Playwright), device scale 1, viewports 360x780, 768x1024 and 1280x900, reduced motion on, from dev-only preview pages with sample data (no login or database reachable from the sandbox). Preview pages: `/design-preview/lessons`, `/calendar`, `/dashboard`, `/setup`, `/student`. They are 404 unless built with `NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1`. Sample dates are in March 2037 so they never look past.

## Retake

From `web/`, after a build with the flag and the dummy `NEXT_PUBLIC_*` variables from `.github/workflows/verify.yml`, and `npx next start -p 3126`:

```
BASE_URL=http://localhost:3126 CHECKS=1 node e2e/screenshots/step-04b-lessons.mjs
BOBBIN_ATLAS=<path to bobbin-appatlas> node e2e/screenshots/step-04b-compare.mjs
BASE_URL=http://localhost:3126 node e2e/screenshots/step-04b-audit.mjs
```

File names are `<role>-<state id>-<width>.png`. Every row exists at 360, 768 and 1280. `checks.log` lists, per page and width, horizontal overflow (none anywhere) and controls under 44 px (see REVIEW.md). Side by side images with Bobbin (Bobbin left) are in `compare/`. Bobbin screenshots are the owner's research. Review notes: `REVIEW.md`.

## Independent tutor

| Image (add -360, -768, -1280) | State ID | Shows |
|---|---|---|
| `independent-cal` | `cal` | CAL-01 Calendar, month with the 4th selected |
| `independent-cal-empty-day` | `cal-empty-day` | CAL-01 a day with no lessons |
| `independent-db-attention` | `db-attention` | DB-03 to DB-06 Dashboard with lesson rows, Needs attention and Suggestions |
| `independent-db-quiet-today` | `db-quiet-today` | DB-03 Today with no lessons |
| `independent-ll-01` | `ll-01` | LL-01 Lessons list, populated |
| `independent-ll-01-empty` | `ll-01-empty` | LL-01 no lessons yet |
| `independent-lp-01` | `lp-01` | LP-01 Lesson page, Lesson plan tab |
| `independent-lp-02-not-held` | `lp-02-not-held` | LP-02 Not held banner |
| `independent-lp-03` | `lp-03` | LP-03 Reschedule sheet |
| `independent-lp-04` | `lp-04` | LP-04 Cancel sheet |
| `independent-lw-1` | `lw-1` | LW-1 Course and students |
| `independent-lw-2` | `lw-2` | LW-2 Topic and time |
| `independent-lw-3` | `lw-3` | LW-3 Review |
| `independent-setup-some` | `setup-some` | SET-01 Setup with Schedule your first lesson live |

## Agency admin

| Image (add -360, -768, -1280) | State ID | Shows |
|---|---|---|
| `admin-cal` | `cal` | CAL-01 Calendar, month with the 4th selected |
| `admin-cal-empty` | `cal-empty` | CAL-01 no lessons |
| `admin-cal-empty-day` | `cal-empty-day` | CAL-01 a day with no lessons |
| `admin-cal-error` | `cal-error` | CAL-01 error |
| `admin-cal-loading` | `cal-loading` | CAL-01 loading |
| `admin-cal-stale` | `cal-stale` | CAL-01 refresh failed, old lessons stay |
| `admin-db-attention` | `db-attention` | DB-03 to DB-06 Dashboard with lesson rows, Needs attention and Suggestions |
| `admin-db-populated` | `db-populated` | DB-03, DB-04 Dashboard Today and This week |
| `admin-ll-01` | `ll-01` | LL-01 Lessons list, populated |
| `admin-ll-01-empty` | `ll-01-empty` | LL-01 no lessons yet |
| `admin-ll-01-error` | `ll-01-error` | LL-01 error with retry |
| `admin-ll-01-loading` | `ll-01-loading` | LL-01 loading |
| `admin-ll-01-no-results` | `ll-01-no-results` | LL-01 filters with no matches |
| `admin-ll-01-tab-not-held` | `ll-01-tab-not-held` | LL-01 Not held tab |
| `admin-lp-01` | `lp-01` | LP-01 Lesson page, Lesson plan tab |
| `admin-lp-01-notes` | `lp-01-notes` | LP-01 Notes tab |
| `admin-lp-01-objectives` | `lp-01-objectives` | LP-01 plan objectives |
| `admin-lp-01-series` | `lp-01-series` | LP-01 lesson in a series |
| `admin-lp-01-zones` | `lp-01-zones` | LP-01 two time zones |
| `admin-lp-02-awaiting` | `lp-02-awaiting` | LP-02 Awaiting summary banner |
| `admin-lp-02-cancelled-undo` | `lp-02-cancelled-undo` | LP-02 Cancelled with Undo |
| `admin-lp-02-not-held` | `lp-02-not-held` | LP-02 Not held banner |
| `admin-lp-03` | `lp-03` | LP-03 Reschedule sheet |
| `admin-lp-03-clash` | `lp-03-clash` | LP-03 clash warning |
| `admin-lp-04` | `lp-04` | LP-04 Cancel sheet |
| `admin-lp-04-series` | `lp-04-series` | LP-04 cancel in a series |
| `admin-lp-error` | `lp-error` | Lesson page error |
| `admin-lp-handoff` | `lp-handoff` | Move a leaving tutor's lessons |
| `admin-lp-loading` | `lp-loading` | Lesson page loading |
| `admin-lp-students` | `lp-students` | Edit students sheet |
| `admin-lp-tutor` | `lp-tutor` | Change tutor sheet |
| `admin-lw-1` | `lw-1` | LW-1 Course and students |
| `admin-lw-1-errors` | `lw-1-errors` | LW-1 with errors |
| `admin-lw-2` | `lw-2` | LW-2 Topic and time |
| `admin-lw-2-clash` | `lw-2-clash` | LW-2 tutor clash warning |
| `admin-lw-2-plan` | `lw-2-plan` | LW-2 topic chips from the course plan |
| `admin-lw-2-repeat` | `lw-2-repeat` | LW-2 repeat weekly |
| `admin-lw-3` | `lw-3` | LW-3 Review |
| `admin-lw-3-failed` | `lw-3-failed` | LW-3 scheduling failed |
| `admin-lw-3-series` | `lw-3-series` | LW-3 Review of a series |
| `admin-lw-discard` | `lw-discard` | Discard the new lesson confirm |

## Agency tutor

| Image (add -360, -768, -1280) | State ID | Shows |
|---|---|---|
| `tutor-cal` | `cal` | CAL-01 Calendar, month with the 4th selected |
| `tutor-cal-empty-day` | `cal-empty-day` | CAL-01 a day with no lessons |
| `tutor-db-attention` | `db-attention` | DB-03 to DB-06 Dashboard with lesson rows, Needs attention and Suggestions |
| `tutor-ll-01` | `ll-01` | LL-01 Lessons list, populated |
| `tutor-ll-01-empty` | `ll-01-empty` | LL-01 no lessons yet |
| `tutor-lp-01` | `lp-01` | LP-01 Lesson page, Lesson plan tab |
| `tutor-lp-03` | `lp-03` | LP-03 Reschedule sheet |
| `tutor-lp-04` | `lp-04` | LP-04 Cancel sheet |
| `tutor-lw-1` | `lw-1` | LW-1 Course and students |

## Student

| Image (add -360, -768, -1280) | State ID | Shows |
|---|---|---|
| `student-sa-03-home-lessons` | `sa-03-home-lessons` | SA-03 Student Home with next lesson |
| `student-sa-03-home-lessons-loading` | `sa-03-home-lessons-loading` | SA-03 Home loading |
| `student-sa-04` | `sa-04` | SA-04 Student Lessons, Upcoming |
| `student-sa-04-empty` | `sa-04-empty` | SA-04 empty |
| `student-sa-04-error` | `sa-04-error` | SA-04 error |
| `student-sa-04-loading` | `sa-04-loading` | SA-04 loading |
| `student-sa-04-past` | `sa-04-past` | SA-04 Past |
| `student-sa-05` | `sa-05` | SA-05 Student lesson page |
| `student-sa-05-cancelled` | `sa-05-cancelled` | SA-05 Cancelled |
| `student-sa-05-error` | `sa-05-error` | SA-05 error |
| `student-sa-05-loading` | `sa-05-loading` | SA-05 loading |
| `student-sa-05-missed` | `sa-05-missed` | SA-05 Missed |
| `student-sa-05-not-held` | `sa-05-not-held` | SA-05 Didn't go ahead |
| `student-sa-05-other-zone` | `sa-05-other-zone` | SA-05 tutor in another time zone |

## Compare images

| Image | Shows |
|---|---|
| `compare/calendar-month.png` | Bobbin left, Kanvise right; the title names the spec screen |
| `compare/calendar-tutor.png` | Bobbin left, Kanvise right; the title names the spec screen |
| `compare/dashboard-tutor.png` | Bobbin left, Kanvise right; the title names the spec screen |
| `compare/lesson-page-notes.png` | Bobbin left, Kanvise right; the title names the spec screen |
| `compare/lesson-page-plan.png` | Bobbin left, Kanvise right; the title names the spec screen |
| `compare/lesson-page.png` | Bobbin left, Kanvise right; the title names the spec screen |
| `compare/lessons-filters.png` | Bobbin left, Kanvise right; the title names the spec screen |
| `compare/lessons-list-default.png` | Bobbin left, Kanvise right; the title names the spec screen |
| `compare/lessons-list.png` | Bobbin left, Kanvise right; the title names the spec screen |
| `compare/student-home.png` | Bobbin left, Kanvise right; the title names the spec screen |
| `compare/student-lesson.png` | Bobbin left, Kanvise right; the title names the spec screen |
| `compare/wizard-step-1.png` | Bobbin left, Kanvise right; the title names the spec screen |
| `compare/wizard-step-2.png` | Bobbin left, Kanvise right; the title names the spec screen |
| `compare/wizard-step-3.png` | Bobbin left, Kanvise right; the title names the spec screen |
