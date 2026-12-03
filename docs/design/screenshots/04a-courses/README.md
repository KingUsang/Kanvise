# Build step 4a screenshots: courses, resources, student courses

**Captured:** Chromium (Playwright), device scale 1, viewports 360x780, 768x1024 and 1280x900, reduced motion on, from dev-only preview pages with sample data (no login or database reachable from the sandbox). Preview pages: `/design-preview/courses`, `/design-preview/resources`, `/design-preview/student`, `/design-preview/setup?sample=1`. They are 404 unless built with `NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1`.

## Retake

From `web/`, after a build with the flag and the dummy `NEXT_PUBLIC_*` variables from `.github/workflows/verify.yml`, and `npx next start -p 3126`:

```
BASE_URL=http://localhost:3126 node e2e/screenshots/step-04a-courses.mjs
BOBBIN_ATLAS=<path to bobbin-appatlas> node e2e/screenshots/step-04a-compare.mjs
```

File names are `<role>-<state id>-<width>.png`. Every row below exists at 360, 768 and 1280. Roles: independent tutor, agency admin (full set), agency tutor (read only screens), student. Side by side images with Bobbin (Bobbin left) are in `compare/`; each title names the spec screen. Bobbin screenshots are the owner's research.

## Images

### Independent tutor

| Image (add -360, -768, -1280) | State ID | Shows |
|---|---|---|
| `independent-crs-01` | `crs-01` | CRS-01 Courses list, populated |
| `independent-crs-01-error` | `crs-01-error` | CRS-01 error with retry |
| `independent-crs-01-loading` | `crs-01-loading` | CRS-01 loading |
| `independent-crs-01-no-results` | `crs-01-no-results` | CRS-01 search with no matches (filtered empty) |
| `independent-crs-01-sample` | `crs-01-sample` | CRS-01 with the sample course banner |
| `independent-crs-02` | `crs-02` | CRS-02 empty list |
| `independent-crs-02-sample` | `crs-02-sample` | CRS-02 empty list with sample banner |
| `independent-crs-03` | `crs-03` | CRS-03 course Summary |
| `independent-crs-03-archived` | `crs-03-archived` | Summary of an archived course |
| `independent-crs-03-error` | `crs-03-error` | Summary error |
| `independent-crs-03-loading` | `crs-03-loading` | Summary loading |
| `independent-crs-03-plan` | `crs-03-plan` | Course plan tab (page frame) |
| `independent-crs-03-sample` | `crs-03-sample` | Summary of the sample course |
| `independent-crs-03-trial` | `crs-03-trial` | Summary on a trial |
| `independent-crs-04` | `crs-04` | CRS-04 plan, group, Everyone |
| `independent-crs-04-draft` | `crs-04-draft` | CRS-04 draft plan |
| `independent-crs-04-empty` | `crs-04-empty` | CRS-04 blank plan |
| `independent-crs-04-one-to-one` | `crs-04-one-to-one` | CRS-04 plan, one-to-one |
| `independent-crs-04-removal` | `crs-04-removal` | CRS-04 removal confirm |
| `independent-crs-04-review` | `crs-04-review` | CRS-04 Review changes sheet |
| `independent-crs-05` | `crs-05` | CRS-05 course Resources tab |
| `independent-crs-05-add-menu` | `crs-05-add-menu` | Resources tab Add menu |
| `independent-crs-06-copy` | `crs-06-copy` | CRS-06 copy plan dialog |
| `independent-crs-edit` | `crs-edit` | Edit course dialog |
| `independent-cw-1` | `cw-1` | CW-1 Course details |
| `independent-cw-1-errors` | `cw-1-errors` | CW-1 with errors |
| `independent-cw-1-trial` | `cw-1-trial` | CW-1 on a trial |
| `independent-cw-2` | `cw-2` | CW-2 People |
| `independent-cw-2-errors` | `cw-2-errors` | CW-2 with errors |
| `independent-cw-2-group` | `cw-2-group` | CW-2 group |
| `independent-cw-2-one-to-one` | `cw-2-one-to-one` | CW-2 single student picker (one-to-one) |
| `independent-cw-3` | `cw-3` | CW-3 Review |
| `independent-cw-3-failed` | `cw-3-failed` | CW-3 create failed |
| `independent-cw-3-trial` | `cw-3-trial` | CW-3 on a trial |
| `independent-rs-01` | `rs-01` | RS-01 library |
| `independent-rs-01-empty` | `rs-01-empty` | library empty |
| `independent-rs-02` | `rs-02` | Upload files dialog |
| `independent-setup-sample` | `setup-sample` | Setup page sample course card |

### Agency admin

| Image (add -360, -768, -1280) | State ID | Shows |
|---|---|---|
| `admin-crs-01` | `crs-01` | CRS-01 Courses list, populated |
| `admin-crs-01-error` | `crs-01-error` | CRS-01 error with retry |
| `admin-crs-01-loading` | `crs-01-loading` | CRS-01 loading |
| `admin-crs-01-no-results` | `crs-01-no-results` | CRS-01 search with no matches (filtered empty) |
| `admin-crs-01-sample` | `crs-01-sample` | CRS-01 with the sample course banner |
| `admin-crs-02` | `crs-02` | CRS-02 empty list |
| `admin-crs-02-sample` | `crs-02-sample` | CRS-02 empty list with sample banner |
| `admin-crs-03` | `crs-03` | CRS-03 course Summary |
| `admin-crs-03-archived` | `crs-03-archived` | Summary of an archived course |
| `admin-crs-03-error` | `crs-03-error` | Summary error |
| `admin-crs-03-loading` | `crs-03-loading` | Summary loading |
| `admin-crs-03-plan` | `crs-03-plan` | Course plan tab (page frame) |
| `admin-crs-03-sample` | `crs-03-sample` | Summary of the sample course |
| `admin-crs-03-trial` | `crs-03-trial` | Summary on a trial |
| `admin-crs-04` | `crs-04` | CRS-04 plan, group, Everyone |
| `admin-crs-04-draft` | `crs-04-draft` | CRS-04 draft plan |
| `admin-crs-04-empty` | `crs-04-empty` | CRS-04 blank plan |
| `admin-crs-04-one-to-one` | `crs-04-one-to-one` | CRS-04 plan, one-to-one |
| `admin-crs-04-removal` | `crs-04-removal` | CRS-04 removal confirm |
| `admin-crs-04-review` | `crs-04-review` | CRS-04 Review changes sheet |
| `admin-crs-04-summary` | `crs-04-summary` | Plan summary card |
| `admin-crs-05` | `crs-05` | CRS-05 course Resources tab |
| `admin-crs-05-add-menu` | `crs-05-add-menu` | Resources tab Add menu |
| `admin-crs-05-empty` | `crs-05-empty` | Resources tab empty |
| `admin-crs-05-not-shared` | `crs-05-not-shared` | Resources tab with the same notice |
| `admin-crs-06` | `crs-06` | CRS-06 start a plan (empty card) |
| `admin-crs-06-copy` | `crs-06-copy` | CRS-06 copy plan dialog |
| `admin-crs-06-copy-empty` | `crs-06-copy-empty` | Copy dialog, no courses to copy |
| `admin-crs-08` | `crs-08` | CRS-08 plan progress |
| `admin-crs-add-students` | `crs-add-students` | Add students dialog |
| `admin-crs-add-tutors` | `crs-add-tutors` | Add tutors dialog |
| `admin-crs-archive` | `crs-archive` | Archive dialog |
| `admin-crs-delete` | `crs-delete` | Delete course dialog |
| `admin-crs-edit` | `crs-edit` | Edit course dialog |
| `admin-cw-1` | `cw-1` | CW-1 Course details |
| `admin-cw-1-errors` | `cw-1-errors` | CW-1 with errors |
| `admin-cw-1-trial` | `cw-1-trial` | CW-1 on a trial |
| `admin-cw-2` | `cw-2` | CW-2 People |
| `admin-cw-2-add-student` | `cw-2-add-student` | CW-2 inline add student |
| `admin-cw-2-errors` | `cw-2-errors` | CW-2 with errors |
| `admin-cw-2-group` | `cw-2-group` | CW-2 group |
| `admin-cw-2-one-to-one` | `cw-2-one-to-one` | CW-2 single student picker (one-to-one) |
| `admin-cw-3` | `cw-3` | CW-3 Review |
| `admin-cw-3-failed` | `cw-3-failed` | CW-3 create failed |
| `admin-cw-3-trial` | `cw-3-trial` | CW-3 on a trial |
| `admin-cw-discard` | `cw-discard` | Discard changes confirm |
| `admin-db-02-sample` | `db-02-sample` | DB-02 dashboard sample course banner |
| `admin-rs-01` | `rs-01` | RS-01 library |
| `admin-rs-01-deleted` | `rs-01-deleted` | Recently deleted |
| `admin-rs-01-empty` | `rs-01-empty` | library empty |
| `admin-rs-01-error` | `rs-01-error` | library error |
| `admin-rs-01-folder` | `rs-01-folder` | inside a folder |
| `admin-rs-01-loading` | `rs-01-loading` | library loading |
| `admin-rs-01-not-shared` | `rs-01-not-shared` | library with the notice that a saved file was not shared with its course |
| `admin-rs-02` | `rs-02` | Upload files dialog |
| `admin-rs-03` | `rs-03` | New folder dialog |
| `admin-rs-04` | `rs-04` | Attach to a course dialog |
| `admin-rs-06` | `rs-06` | Delete file confirm |

### Agency tutor

| Image (add -360, -768, -1280) | State ID | Shows |
|---|---|---|
| `tutor-crs-01` | `crs-01` | CRS-01 Courses list, populated |
| `tutor-crs-01-sample` | `crs-01-sample` | CRS-01 with the sample course banner |
| `tutor-crs-02` | `crs-02` | CRS-02 empty list |
| `tutor-crs-03` | `crs-03` | CRS-03 course Summary |
| `tutor-crs-04` | `crs-04` | CRS-04 plan, group, Everyone |
| `tutor-crs-04-read-only` | `crs-04-read-only` | CRS-04 read only (agency tutor) |
| `tutor-crs-05` | `crs-05` | CRS-05 course Resources tab |
| `tutor-crs-05-read-only` | `crs-05-read-only` | Resources tab, read only |
| `tutor-crs-06` | `crs-06` | CRS-06 start a plan (empty card) |
| `tutor-crs-08` | `crs-08` | CRS-08 plan progress |
| `tutor-rs-01` | `rs-01` | RS-01 library |

### Student

| Image (add -360, -768, -1280) | State ID | Shows |
|---|---|---|
| `student-sa-07-empty` | `sa-07-empty` | SA-07 student Courses empty |
| `student-sa-07-list` | `sa-07-list` | SA-07 student Courses list |
| `student-sa-08-plan` | `sa-08-plan` | SA-08 student course, plan |
| `student-sa-08-resources` | `sa-08-resources` | SA-08 student course, shared files |

## Side by side (compare/)

- `compare/course-actions-edit.png`
- `compare/course-add-students.png`
- `compare/course-add-tutors.png`
- `compare/course-delete.png`
- `compare/course-page.png`
- `compare/course-plan.png`
- `compare/course-resources-add.png`
- `compare/course-resources.png`
- `compare/course-summary.png`
- `compare/courses-empty-sample.png`
- `compare/courses-list.png`
- `compare/courses-tutor.png`
- `compare/library-folder.png`
- `compare/library-upload.png`
- `compare/library.png`
- `compare/plan-blank.png`
- `compare/plan-copy.png`
- `compare/wizard-step-1.png`
- `compare/wizard-step-2.png`
- `compare/wizard-step-3.png`
