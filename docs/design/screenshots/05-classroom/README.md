# Step 5 screenshots: classroom, Recordings, Live lessons, lesson links

**Captured:** Chromium (Playwright), scale 1, viewports 360x780, 768x1024 and 1280x900, reduced motion on, from the dev-only preview pages with sample data (no login, database or PlugNMeet in the sandbox). Preview pages are 404 unless built with `NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1`. Only new or changed screens and key states are here.

The classroom previews draw a dark placeholder ("PlugNMeet room (preview)") where the PlugNMeet room goes. The room itself, its branding with the Kanvise colours and logo, and docking next to the real client were not captured: there is no PlugNMeet server here.

## Retake

From `web/`, after a build with the flag and the dummy `NEXT_PUBLIC_*` values from `.github/workflows/verify.yml`, and `npx next start -p 3127`:

```
BASE_URL=http://localhost:3127 CHECKS=1 node e2e/screenshots/step-05-classroom.mjs
BOBBIN_ATLAS=<path to bobbin-appatlas> node e2e/screenshots/step-05-classroom-compare.mjs
```

File names are `<role>-<state id>-<width>.png`. Every row exists at 360, 768 and 1280. `checks.log` lists, per page and width, horizontal overflow (none anywhere) and controls under 44 px. What it still lists: the shell Search button (40 px, from step 1), radio buttons and checkboxes drawn at 20 px inside labels that are at least 44 px tall, the lesson title links on the dashboard (24 px, unchanged since step 2), and Calendar blocks that the preview forces into Week view at 360 px (real phones get Agenda and Day). `compare/` has Bobbin on the left and Kanvise on the right.

The dialog states `admin-cr-09`, `admin-cr-09-no-watch`, `admin-cr-13` and `independent-cr-07-no-summary` log React error 418 (hydration) in the preview, because the dialog is open on first render. In the app these dialogs open only after the page has loaded. Earlier steps' dialog previews log the same.

## Independent tutor (role=independent)

| Image | Page and state ID | Shows |
|---|---|---|
| `independent-cr-01`, `-cr-01-loading`, `-cr-01-offline`, `-cr-01-unavailable`, `-cr-01-opens-later` | classroom | Before the lesson: Start lesson, Enter without starting, loading, offline, unavailable, opens later |
| `independent-cr-01-consent`, `-cr-01-no-recording` | classroom | Recording line when a student has not consented, and when the account does not record |
| `independent-cr-01-auto-ended` | classroom | Ended because everyone left, with Restart this lesson |
| `independent-cr-03`, `-cr-03-running`, `-cr-03-open` | classroom | Lesson tools docked from 1024 px; in a drawer or bottom sheet below (`-open`) |
| `independent-cr-03-welcome`, `-cr-03-end-confirm`, `-cr-03-alerts`, `-cr-03-consent`, `-cr-03-elsewhere` | classroom | First visit, End lesson check, Alerts tip, consent line, open on another device |
| `independent-cr-03-notes`, `-cr-03-notes-offline`, `-cr-03-plan` | classroom | Notes (autosave), Notes offline, Lesson plan |
| `independent-cr-03-last`, `-cr-03-last-empty` | classroom | Last lesson, and no earlier lesson |
| `independent-cr-03-loading`, `-cr-03-error`, `-cr-03-offline` | classroom | Lesson tools loading, error, offline |
| `independent-cr-04`, `-cr-05` | classroom | Student bar, reconnecting |
| `independent-cr-07`, `-cr-07-nobody`, `-cr-07-no-summary`, `-cr-08` | classroom | Lesson ended, nobody came, No summary needed, student end screen |
| `independent-rec`, `-rec-open`, `-rec-empty` | recordings | Recordings with no Tutor filter, who came, empty |
| `independent-lp-05`, `-lp-02-live`, `-lp-02-session` | lessons | Join classroom and join links, Rejoin while live, Session tab |
| `independent-db-classroom` | dashboard `data=classroom` | Join on lessons that have not ended, Live, 1 join link to send |

## Agency admin (role=admin)

| Image | Page and state ID | Shows |
|---|---|---|
| `admin-cr-09`, `-cr-09-no-watch` | classroom | Join as an admin? with Lead and Watch; Watch hidden while the tutor is not in |
| `admin-cr-03-admin-lead`, `-cr-03-admin-watch`, `-cr-04-admin` | classroom | Lesson tools when leading, read-only tools when watching with Lead the room, student bar line |
| `admin-cr-13` | classroom | Report a concern |
| `admin-rec`, `-rec-empty`, `-rec-loading`, `-rec-error`, `-rec-offline`, `-rec-stale`, `-rec-no-match` | recordings | Every recording state in one list; empty, loading, error, offline, refresh failed, no match |
| `admin-rec-open`, `-rec-open-consent`, `-rec-open-loading`, `-rec-open-error` | recordings | Who came (expanded row), not recorded for consent, loading, error |
| `admin-rec-player`, `-rec-player-error`, `-rec-delete` | recordings | Player loading, cannot play, Delete this recording? |
| `admin-live`, `-live-empty`, `-live-loading`, `-live-error`, `-live-offline`, `-live-stale` | live | Live lessons (DB-09) |
| `admin-lp-05`, `-lp-05-loading`, `-lp-05-error`, `-lp-05-offline`, `-lp-05-other-device` | lessons | Join links per student (LP-05) and their states |
| `admin-lp-02-live`, `-lp-02-session`, `-lp-02-session-loading`, `-lp-02-session-error`, `-lp-02-session-not-recorded` | lessons | Rejoin classroom, Session tab and its states |
| `admin-db-classroom` | dashboard `data=classroom` | Join, Live, Links to send, Live now (2) |
| `admin-cal-week`, `admin-cal-agenda` | calendar | Carry-over: Week blocks at least 44 px; no floating New lesson button over Agenda |

## Agency tutor (role=tutor)

`tutor-cr-01`, `-cr-03-running`, `-cr-03-admin-present` (an admin is in the room), `-cr-03-last`, `-cr-07`, `tutor-rec` and `-rec-open` (no Tutor filter, no Delete), `tutor-lp-05`, `-lp-02-live`, `-lp-02-session`, `tutor-db-classroom`.

## Student

| Image | State ID | Shows |
|---|---|---|
| `student-cr-02`, `-cr-02-late`, `-cr-02-opens-later`, `-cr-02-going-in` | classroom `role=student` | Waiting for the tutor, running late, opens later, going in |
| `student-cr-02-loading`, `-cr-02-offline`, `-cr-02-error` | classroom | Loading, offline, error |
| `student-cr-02-link-replaced`, `-cr-02-elsewhere`, `-cr-02-sign-in` | classroom | Link replaced, in this lesson on another device, sign in |
| `student-cr-02-left`, `-cr-02-ended`, `-cr-02-cancelled` | classroom | Left, ended, cancelled |
| `student-cr-04-consent` | classroom | Student bar with the recording dot |
| `student-sa-05-rec`, `-rec-missed`, `-rec-none`, `-rec-processing`, `-rec-loading`, `-rec-error` | `/design-preview/student?state=` | Recording card on a past lesson: own attendance only, Watch, missed, no recording, processing, loading, error |
