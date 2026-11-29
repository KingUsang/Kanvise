# Step 5: Classroom

Branch `redesign/05-classroom` from `origin/staging` (f511d33). Specs: `docs/design/redesign/07-classroom.md`, 17 (recordings and attendance), 08 SM-07, 18 (notifications), 03 (DB-03, DB-05, DB-08, DB-09), 05 (LP-01, LP-02, LP-05), HANDOFF. Detail for reviewers is in `REVIEW.md`. Screenshots are in `docs/design/screenshots/05-classroom/` (README lists every image).

## Scope

Shipped:
- Classroom entry with no waking or warming screen (the PlugNMeet server runs all the time).
- Classroom data model, rules and API: lesson start, end, automatic end and restart, personal join links, presence, one device at a time, recording consent rule, attendance rules, recording retention.
- Classroom screens CR-01 to CR-09 and CR-13, with Lesson tools docked beside the room on wide screens and in a drawer or sheet below 1024 px.
- Admin **Lead** and **Watch** (CR-09) and the **Last lesson** shortcut in Lesson tools. The owner confirmed both are in scope. They are visible, with no flag.
- The four CR-11 alerts only: student reminder, lesson started, student waiting, not started 10 minutes after the start time. Plus Remind (NTF-210) from Lesson tools.
- Recordings page (REC-01 to REC-04, REC-06, REC-07), the lesson page Session tab, and the student Recording card (REC-08).
- Dashboard: Join on every lesson that has not ended, Live chip, Links to send (DB-05), Live now (DB-08), Live lessons page (DB-09).
- Lesson page: Join classroom or Rejoin classroom as the main action, each student's link with Copy, WhatsApp, Email and Get a new link (LP-05).
- Carry-over from #88: Week blocks at least 44 px; no floating New lesson button over the Agenda chips at 360 px (99c0f42). N8 same-slot guard.
- PlugNMeet branding with Kanvise colours and logo only. PlugNMeet is not forked or patched. Indigo, never orange.

Hidden, not disabled (nothing in the DOM, tested):
- CR-10 device check and Test your microphone (only the browser prompt PlugNMeet triggers stays).
- REC-05 Export CSV.
- CR-14 Add a device.
- CR-12 "Let {student} know" chips and the alerts tied to them.
- Quick check in Lesson tools.
- Set homework (step 7), Write summary (step 6), the CR-08 homework line, Materials.
- Setup row "Check your classroom" and the dashboard **Test classroom** button (they depend on the cut device check; see owner questions).

Removed: server waking and warming (part 1 below).

## What shipped, by part

### Part 1: classroom waking removed (75cb0d7)

- `api/src/plugnmeet/classroom-lifecycle.ts`: Azure VM start, deallocate and warm-up removed. `ensurePlugNmeetReady` only checks that the server answers (`ready` or `unavailable`).
- `api/src/jobs/scheduler.ts`: the warm-up job and idle deallocate step removed. Room reconcile every 5 minutes stays.
- `api/src/routes/live-classes.ts`: `GET /:id/readiness` and `/readiness/stream` and the request-time recorder wake call removed. The 202 for a start already claimed by another request stays (double-click guard).
- `web/src/app/class/[id]/PreparingClassroom.tsx` renamed `ClassroomEntry.tsx`.
- `docs/deviations.md`: DEV-PNM-003, DEV-LVC-007 and DEV-LVC-028 closed (text appended only).

### Part 2: data model and API (c3db3ce to 2f103f4)

- Migration `20261211090000_classroom_model.sql`: columns on `live_classes`, `live_class_recordings`, `live_class_recaps`; tables `lesson_join_links`, `lesson_presence`, `lesson_waiting`, `recording_consent_history` (service role only); functions for consent, links, start, end, restart (60 minutes), close without summary, erase student data; triggers for the N8 same-slot guard, consent history and retention date.
- `routes/lesson-classroom.ts` (staff and `/public/lesson-links/:token/...`), `routes/recordings.ts` (list, detail, play, delete, the student's own lesson). Links come from the link id and a server secret (`LESSON_LINK_SECRET`, falls back to `CLASS_LINK_ENCRYPTION_KEY`); only a hash is stored.
- Jobs every minute: alerts and automatic end; retention hourly. The older 15 minute `live_class_reminder` is no longer scheduled, so students get one reminder.

### Part 3: room, branding and docking (c7fdfd7, afc2b91)

See "Docking and branding outcome" below.

### Part 4: classroom screens (13743bc to 668d7c1)

- CR-01 `PreEntry.tsx`, CR-02 `StudentWaiting.tsx` (also the public personal link page `/join/lesson/:token`), CR-03 `LessonTools.tsx` with `useLessonTools.ts`, CR-04 `StudentBar.tsx`, CR-05 reconnecting, CR-06 Restart this lesson, CR-07 and CR-08 `LessonEnded.tsx` with SM-07 No summary needed, CR-09 `AdminJoinDialog.tsx`, CR-13 `ReportConcern.tsx`.
- API: Watch gets a token without moderator rights and can never start or end; Lead enters with takeover. `GET /:id/last-lesson`, `/student-state`, `/concern`, `/remind/:studentId`. Migration `20261212090000_lesson_remind.sql`.

### Part 5: dashboard, lessons and recordings (4926223, 99c0f42, e8986ca, ac0ad80, 4b3c16a)

- Dashboard (`components/dashboard/home/dashboard-home-view.tsx`): Join on planned, starting soon and live lessons; Live chip; "2 join links to send" with "Alex has no email. Send Alex's links for this week's 2 lessons."; Live now (N) for agency admins.
- Live lessons (`app/dashboard/lessons/live`, `live-lessons-view.tsx`): admins only, refreshes every 15 seconds, announces count changes, empty, loading, error, offline and refresh failed states. Join is off while offline, with the reason shown.
- Lesson page (`lesson-page-view.tsx`, `student-links.tsx`): Join classroom primary while planned or live, Reschedule moves to the menu; Session tab once a lesson has started; links per student with loading, error, offline and "opened on another device". Copy, WhatsApp or Email marks the link as shared (migration `20261213090000_lesson_link_shared.sql`), which clears it from Links to send.
- Recordings (`app/dashboard/recordings`, `components/dashboard/recordings/*`): filters (course, student, tutor for admins, date range) and sort in the URL, 25 rows a page, every recording state in the spec's words, expanded who came, player with speeds and keyboard skip, Delete with confirmation, cards on phones. Empty, loading, error, offline, refresh failed and no match states. Recordings is in the sidebar under Library.
- Student Recording card (`student-recording-card.tsx`): only the student's own attendance; a recording they cannot watch, never made or deleted all read "No recording for this lesson."
- API: `GET /recordings/lessons/:id` now returns `started_at` and `ended_at`.

### Part 6: evidence (a330847, 8483fc7, cc7a32b)

- Design previews for the new screens: `/design-preview/recordings`, `/design-preview/live`, new states on `lessons` (lp-05*, lp-02-session*), `dashboard` (`data=classroom`) and `student` (sa-05-rec*). All 404 unless `NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1`. Each has a render test.
- 107 states at 360, 768 and 1280 (321 images) for independent tutor, agency admin, agency tutor and student, plus 17 Bobbin side by sides. Scripts: `web/e2e/screenshots/step-05-classroom.mjs` and `-compare.mjs`.
- Checks on every shot: no horizontal overflow anywhere. Under 44 px only items that predate this step or are inside 44 px labels (README explains each). Two new ones found and fixed: the Live lessons title link, and the phone Recordings card that showed "-" for a running lesson (now "In progress").
- `docs/operations/plugnmeet-integration-reference.md`: new "What Kanvise sets (step 5)" section.

## Docking and branding outcome

- **Docking:** Lesson tools docks beside the room from 1024 px (`DOCK_QUERY` in `ClassroomLayout.tsx`). Below that, a Lesson tools button opens a side drawer (640 px and up) or a bottom sheet. The room is not reloaded when the window resizes or the lesson starts. Tools state lives above the panel, so closing the sheet loses nothing. Fallback if docking misbehaves with the real client: set `DOCK_QUERY` to a query that never matches, which gives the drawer everywhere.
- **Branding:** colours and logo only. Indigo `#312783` buttons, dark header, footer and side panel, the Kanvise logo, and `web/public/plugnmeet-kanvise-dark.css` for the dark theme (colours and backgrounds only). The old orange `#994704` is gone; tests fail if orange or layout rules return. HTTPS addresses only. `copyright_conf.display` is false.

## Checked only against mocks

There is no PlugNMeet server, Docker, Supabase or push service in the sandbox. Not checked live:
- The PlugNMeet client: docking with its own CSS, the style sheet selectors, whether it starts in the dark theme, room tokens, ending the room, Watch token rights.
- Webhook-driven presence and attendance from a real room.
- Push and email delivery for the alerts, Remind and Report a concern.
- Recording playback URLs and real recording files.
- The classroom previews draw a placeholder where the room goes.

## Verification (final, foreground, logs in `/projects/sandbox/.scratch/f6c/`)

Web build and tests use `NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy`.

| Check | Baseline (f511d33) | Final |
|---|---|---|
| web lint | 0 errors, 212 warnings | 0 errors, 223 warnings |
| web type-check | pass | pass |
| web vitest | pass | 219 files, 2284 tests passed |
| api vitest | 1908 passed | 172 files, 2046 tests passed |
| api build | pass | pass |
| web build | pass | pass |
| SQL harness `--all` | pass | pass: 124 migrations applied, 30 files (classroom_model.sql 67 assertions) |

The 10 new lint warnings are `any` in tests and the set-state-in-effect rule the codebase already trips.

## Review follow-ups

A review of this branch found four blocking problems. All four are fixed, each with a test that fails if the fix is reverted.

| Finding | Fix | Test |
|---|---|---|
| Start now skipped the recording consent rule | `POST /live-classes/start-now` runs the same decision as opening a scheduled lesson and passes it to room creation (`live-classes.ts`) | `live-classes.start-now.test.ts` |
| Consent could change after the room existed, so the room and what students were told could disagree | Once a room exists the stored decision is not rewritten. At Start lesson, if the room may record but consent is now missing, the room is closed, the lesson goes back to "not opened" with the next room number, and the answer is 409 `RECORDING_CHANGED`. The tutor opens the room again and it opens with recording off. If consent was added later, the room stays unrecorded and the page keeps saying so (`settleRecording` in `lesson-classroom.ts`) | `lesson-classroom.test.ts` (three cases) |
| Watch failed open: a lookup error gave a moderator token | The error now propagates and the route answers 503 with no token. Also found while testing: the takeover route counts an admin as host, so an admin who chose Watch could resume or open the room through `/live-classes/:id/start` with moderator rights. That route now decides by who teaches the lesson, gives Watch a non-moderator token, and refuses to open the room (403 `WATCH_ONLY`) | `live-classes.test.ts` (Watch cases) |
| One device at a time lapsed 90 seconds after connecting | New function `touch_lesson_connection` (migration `20261214090000_lesson_connection_keepalive.sql`, additive, rollback in the header), route `POST /public/lesson-links/:token/keepalive`, and the open room calls it every 20 seconds | `classroom_model.sql` (3 assertions), `lesson-classroom.test.ts`, `LessonJoin.test.tsx` |

Other findings:

| Finding | Outcome |
|---|---|
| Start lesson on a lesson that already started could close the room if consent had been withdrawn | Fixed: a repeated Start (second tab, retry, Lead and tutor both pressing it) never runs the consent check once `lesson_started_at` is set. What a withdrawal during a running lesson should do is a product call, not decided here (owner question 4 area) | `lesson-classroom.test.ts` |
| `RECORDING_CHANGED` shown as a generic error beside a dead room | Fixed: the tutor goes back to the pre-entry screen with the server message and can open the room again | `ClassroomEntry.test.tsx` |
| Keep-alive `held: false` ignored | Fixed: a device that lost the link to "Join here instead" leaves its room and sees the "open on another device" screen | `LessonJoin.test.tsx` |
| Unchecked revoke in admin-mode | Fixed: the error is raised and the route answers 503 (test added) |
| Retention sweep cap of 50 per hour | Fixed: the sweep works in batches of 50 until nothing expired is left, up to 40 batches, oldest first, and skips rows that already failed in this run so a few permanent failures cannot use up the batches (test added) |
| Student downloads | Fixed: REC-08 lets students watch only, so `?download=1` is ignored for students and they get the inline link (test added) |
| 24 hour reminder starved by the 200 lesson cap | Fixed: the reminder job reads every page of 200, up to 25 pages (test added) |
| Auto end with no tutor presence row | Fixed: a lesson is not ended automatically unless the tutor has a presence row that shows they left. A missed webhook now leaves the lesson running until the room closes. I did not add a provider participant check because it cannot be tested without a live PlugNMeet (tests added) |
| No retention backfill | Not changed on purpose. Giving old recordings a `delete_after` would schedule deletion of files the owner has not said may expire. Old recordings are kept until the owner decides (owner question 5) |
| `student_erased` has no producer | Not changed. The recording is shared by every student on a group lesson, so erasing one student should not delete it. The value is only reachable from a database row, so no one sees the copy. Owner question 6 |
| Notifier calls repeat each minute in the 30 minute window (second review item 5) | Not changed. The notification ledger drops repeats, so the cost is queries, not duplicate messages. Skipping them needs a ledger lookup per lesson that is about as expensive |
| Query volume: `/links` creates links on a poll, per-lesson queries in lists | Not changed. Behaviour is correct and the volumes are small (one tutor, up to 50 lessons). Moving link creation out of the GET changes the Links to send flow and belongs in a performance pass. `/state` no longer writes once a room exists |
| Auto end needs a tutor presence row (second review item 8) | Unchanged by design: when an admin led the lesson without the tutor, the room closing path completes the lesson. |
| In-memory concern rate limit | Not changed. It limits one person on one link; a shared store is not worth a new dependency for that. Noted for scale-out |
| Deploy ordering | Added to the release steps below |
| Link secret falls back to `CLASS_LINK_ENCRYPTION_KEY` | Not changed. Set `LESSON_LINK_SECRET` explicitly in production so the two can be rotated apart |

Release steps: the classroom VM must be running all the time before this deploys, because nothing in the API wakes it any more. Set `LESSON_LINK_SECRET`. Apply the migrations in order, then deploy the API, then the web app.

## Issues found, for the owner

| Issue | Why it matters | Fix | Size |
|---|---|---|---|
| Recorder wake-up kept: `api/src/recording/recorder-fleet.ts` still starts and stops the AWS recorder from a scheduler job every minute | A lesson started early can wait up to a minute before recording can begin | Run the recorder all the time, then remove the fleet job (owner question 1) | Small to medium |
| Unused deployment settings: `PLUGNMEET_WORKER_CONTROL_ENABLED`, `AZURE_*` worker variables, and the API VM's "Virtual Machine Contributor" role on the classroom VM | More access than needed | Remove them from the API environment and the role assignment | Small, ops only |
| `07-classroom.md` lines 21, 70 and 103 still describe "Waking the classroom server" | Spec and code disagree | Delete those rows (owner question 2) | Small, docs |
| Objective ticks are kept in the browser only (`localStorage`) | The summary step cannot show "Ticked in the lesson" | A column or table in step 6 | Small |
| Last lesson shows the earlier lesson's published recap text only | "What went well / What to work on" need the summary editor | Step 6 | Medium |
| "Add yourself as a tutor first" ending of the admin dialog not built | An admin who teaches gets no hint to switch role | Needs the admin's can-teach flag in the classroom state | Small |
| Names in Lesson tools lines are first names ("Chidi is watching.") | The spec shows full names | Return the full name from the state API | Small |
| The device that was replaced does not see "You joined from another device." | The old tab only finds out at its next connect | A presence check in the student poll | Small |
| "(Admin watching)" suffix in the PlugNMeet name not built | Spec 07 asks for it; the Kanvise line is the spec's fallback | Pass the suffix in the staff join token in `live-classes.ts` | Small |
| Remind is sent once per student per lesson | The spec says at most once every 5 minutes | Change the ledger key to a 5 minute window | Small |
| A lesson moved after its reminder was sent is not reminded again | A student can miss the reminder for the new time | Reset the reminder ledger on reschedule | Small |
| Tutor email for NTF-212 (not started) not built | Tutors get push and the bell only | Add the email template | Small |
| `docs/deviations.md` DEV-PNM-002 and DEV-TRK-028-05 still mention VM wake | They describe removed code | Close them in a later docs pass (only closing is allowed here, and they are not fully resolved) | Small |

## Owner questions

1. Should the recorder instance also run all the time? Then the recorder fleet job and its scheduler tick can go too.
2. May the waking rows in `07-classroom.md` be deleted in a docs change?
3. "Check your classroom" (setup row, `ships: 5` in `web/src/lib/setup-checklist.ts`) and the dashboard **Test classroom** button need the device check (CR-10), which is cut. They stay hidden. Should they come back with a simpler check (for example opening the room alone), or wait for CR-10?
4. Watch and Last lesson: you said both are in scope, so they ship visible with no flag. What exists: the Watch choice in `AdminJoinDialog.tsx` (offered only while the tutor is in the lesson), read-only Lesson tools when watching, a token without moderator rights (`api/src/routes/live-classes.ts`; the choice is a `lesson_join_links` row with role `admin_watch` or `admin_lead`, read by `adminModeFor` in `api/src/lib/lesson-classroom.ts`), the Last lesson panel in `LessonTools.tsx` with `GET /lesson-classroom/:id/last-lesson`. Please confirm this matches what you want.
5. Should recordings made before this change expire under "Keep recordings for"? Today they never do. If yes, a one-off update can set their `delete_after`.
6. Should erasing a student delete their group-lesson recordings? Today the recording stays and `student_erased` is unused.
