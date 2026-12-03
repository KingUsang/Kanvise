# Step 4b fixes screenshots: full Calendar, lessons at any time, header, student

**Captured:** Chromium (Playwright), scale 1, viewports 360x780, 768x1024 and 1280x900, reduced motion on, from the dev-only preview pages with sample data (no login or database in the sandbox). Preview pages are 404 unless built with `NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1`. Only changed screens and key states are here. Earlier states are in `../04b-lessons/`.

## Retake

From `web/`, after a build with the flag and the dummy `NEXT_PUBLIC_*` values from `.github/workflows/verify.yml`, and `npx next start -p 3127`:

```
BASE_URL=http://localhost:3127 CHECKS=1 node e2e/screenshots/step-04b-fixes.mjs
BOBBIN_ATLAS=<path to bobbin-appatlas> node e2e/screenshots/step-04b-fixes-compare.mjs
```

File names are `<role>-<state id>-<width>.png`. Every row exists at 360, 768 and 1280. `checks.log` lists per page and width the horizontal overflow (none anywhere) and controls under 44 px (see REVIEW.md in the task folder). The preview forces the view in each state, so a 360 image of Month or Week shows what a tablet would see. Real phones are offered Agenda and Day only.

## Agency admin (role=admin)

| Image | Page and state ID | Shows |
|---|---|---|
| `admin-cal` | calendar `cal` | Month, the 4th selected |
| `admin-cal-week` | calendar `cal-week` | Week, 24 hours, Change link |
| `admin-cal-day` | calendar `cal-day` | Day |
| `admin-cal-agenda` | calendar `cal-agenda` | Agenda (phone view) |
| `admin-cal-popover` | calendar `cal-popover` | Lesson popover |
| `admin-cal-filter` | calendar `cal-filter` | Filter menu |
| `admin-cal-filter-course` | calendar `cal-filter-course` | Course facet with search |
| `admin-cal-overnight` | calendar `cal-overnight` | Lesson 11 PM to 1 AM across midnight |
| `admin-cal-empty-day` | calendar `cal-empty-day` | A day with no lessons |
| `admin-cal-loading`, `admin-cal-error`, `admin-cal-stale` | calendar `cal-loading`, `cal-error`, `cal-stale` | Loading, error with Try again, refresh failed |
| `admin-lw-2-overnight` | lessons `lw-2-overnight` | Starts and Ends pickers, ends next day |
| `admin-lw-3-overnight` | lessons `lw-3-overnight` | Review of an overnight lesson |
| `admin-lw-3-zones` | lessons `lw-3-zones` | Review with each student's local time |
| `admin-lw-3-clocks` | lessons `lw-3-clocks` | Clocks-change notice |
| `admin-lw-duplicate` | lessons `lw-duplicate` | Duplicate opens the wizard prefilled |
| `admin-lp-03-overnight` | lessons `lp-03-overnight` | Reschedule across midnight |
| `admin-lp-04-not-held` | lessons `lp-04-not-held` | Mark as cancelled |
| `admin-ll-01` | lessons `ll-01` | Page header divider and lighter title |
| `admin-db-attention` | dashboard `data=attention` | Dashboard header |
| `admin-cfg-p`, `admin-cfg-list`, `admin-cfg-search` | settings `cfg-p`, `cfg-list`, `cfg-search` | Settings with Find a setting only (no Jump to) |

## Independent tutor (role=independent)

`independent-cal`, `-cal-week`, `-cal-agenda`, `-cal-popover` (calendar states as above), `independent-lw-2-overnight`, `independent-lp-03-overnight`, `independent-ll-01`, `independent-db-attention`, `independent-cfg-p`.

## Agency tutor (role=tutor)

`tutor-cal`, `-cal-week`, `-cal-agenda`, `-cal-popover`, `tutor-cal-filter` (no Tutor facet), `tutor-lw-2-overnight`, `tutor-lp-03-overnight`, `tutor-ll-01`, `tutor-db-attention`, `tutor-cfg-p`.

## Student

| Image | State ID (`/design-preview/student?state=`) | Shows |
|---|---|---|
| `student-sa-03-home-lessons` | `sa-03-home-lessons` | Home with the logo top bar on phones |
| `student-sa-03-home-second-account` | `sa-03-home-second-account` | Selected account is Okoro Tutoring: Ada, not Michael |
| `student-sa-04-saved-zone` | `sa-04-saved-zone` | Lesson times in the zone saved in Me |
| `student-sa-05-upcoming` | `sa-05-upcoming` | Lesson page with header |

## Side by side with Bobbin (`compare/`, Bobbin left)

`calendar-month`, `calendar-week`, `calendar-day`, `calendar-filter`, `calendar-tutor-week`, `header-lessons`, `header-settings`, `phone-top-bar`. The atlas has no Bobbin Agenda or popover screenshot, so those two states have no side by side.
