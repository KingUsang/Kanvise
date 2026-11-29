# Step 5: Classroom (work in progress)

## Scope

Built in this step (parts land one by one; this list is the full target):
- Classroom entry without any waking or warming screen (part 1, done).
- The rest of the classroom scope from `docs/design/redesign/07-classroom.md`, 17, 08 (SM-07) and 18, as listed in the task. Later parts will add to this list.

In scope (owner steer, part 2): CR-09 Watch is built in the API (Lead or Watch). The Last lesson shortcut stays in scope and is not part of part 2 (planner to assign it).

Hidden, not disabled. Listed here as later work:
- CR-10 device check page (only the browser microphone prompt PlugNMeet triggers stays)
- REC-05 Export CSV
- CR-14 Add a device
- CR-12 "Let {student} know" chips both ways, and the alerts tied to them
- Quick check in Lesson tools (and its spike)
- Set homework (step 7)
- Write summary (step 6)

Only the four CR-11 alerts are built, through existing channels and the NTF rows in 18.

Also folded in from #88 if cheap (not started): N8 (two moves into the same slot both succeed), short Week blocks under 44 px, New lesson button covering a status chip on Agenda at 360 px.

## Part 1: remove classroom waking

The owner confirmed the PlugNMeet server runs all the time.

Removed:
- `api/src/plugnmeet/classroom-lifecycle.ts`: Azure VM start and deallocate, `warmPlugNmeetForUpcomingClasses`, `deallocateIdlePlugNmeet`, `plugNmeetWorkerConfig`, the in-flight start promise. `ensurePlugNmeetReady` now only checks that the server answers and returns `ready` or `unavailable`. The `preparing` state is gone.
- `api/src/jobs/scheduler.ts`: the `plugnmeet_classroom_warmup` job and the idle-deallocate step. The `plugnmeet_room_lifecycle` job (reconcile inactive rooms, every 5 minutes) stays.
- `api/src/routes/live-classes.ts`: `GET /:id/readiness`, `GET /:id/readiness/stream`, every `preparing` answer that came from waking, and the request-time recorder wake-up call. The 202 `preparing` answer for a start already claimed by another request stays: that is a double-click guard, not waking.
- `web/src/app/class/[id]/PreparingClassroom.tsx` is renamed `ClassroomEntry.tsx`. It never had a wake screen of its own (the wake text lived in the API). It still handles connecting, waiting for tutor, restoring and offline.
- E2E demo specs no longer poll `/readiness` for the server to wake.
- Tests: two worker-configuration tests removed; the start-now test that expected a 202 while the classroom woke now expects the "Nothing was scheduled" failure when the server is unreachable.
- Docs: `docs/operations/plugnmeet-enrolled-pilot.md` (no worker control or Azure variables), `docs/operations/livekit-on-demand-worker.md` (marked historical, as the authority map already says), `api/.env.example`. `docs/deviations.md`: closed DEV-PNM-003, DEV-LVC-007, DEV-LVC-028 (text appended only).

Verification (all against mocks; no live PlugNMeet):

| Check | Baseline | After |
| --- | --- | --- |
| web lint | 0 errors, 212 warnings | 0 errors, 212 warnings |
| web type-check | pass | pass |
| web vitest | pass | 2062 passed |
| api vitest | 1908 passed | 1906 passed (2 removed tests) |
| api build, web build | pass | pass |
| SQL harness `--all` | pass | pass |

## Part 2: classroom data model and API

Migration `supabase/migrations/20261211090000_classroom_model.sql` (additive, rollback plan in the header, only helpers made in the file). It adds:
- Columns on `live_classes` (lesson start, automatic end and restart window, recording decision), `live_class_recordings` (version, duration, delete_after, deleted_*), `live_class_recaps` (No summary needed).
- Tables `lesson_join_links`, `lesson_presence`, `lesson_waiting`, `recording_consent_history` (service role only).
- Functions: consent decision, join link issue and state, one device at a time, start, end, restart (60 minutes), close without summary, erase student data.
- Triggers: N8 same-slot guard (a lock per tutor, checked again when the transaction ends), consent history, recording retention date.
- Differences from spec 20: link expiry and attendance status are worked out when read, not stored (a start, end, restart, cancel or Undo never rewrites rows).

API (`api/src`):
- `routes/lesson-classroom.ts`: `/lesson-classroom/:id/{state,links,start,end,restart,no-summary-needed,attendance,admin-mode}` for staff and `/public/lesson-links/:token/{,waiting,connect,disconnect}` for the personal link. Links are made from the link id and a server secret (`LESSON_LINK_SECRET`, falls back to `CLASS_LINK_ENCRYPTION_KEY`), so Copy shows the same link again; only a hash is stored. Get a new link revokes the old one.
- `routes/recordings.ts`: list, play (students only if the account and the student allow it), delete.
- Consent rule: `routes/live-classes.ts` creates the room with recording on only when the account records and every student has consent. The pre-entry state says who is missing.
- Attendance rules from 17 in `lib/attendance-rules.ts`; tutor and admin time comes from webhooks into `lesson_presence`.
- CR-09: an admin chooses Lead or Watch; Watch cannot start or end and never counts as the tutor.
- N8: `SLOT_TAKEN` is a plain 409 on a move.
- Jobs (`jobs/lesson-alerts.ts`, `jobs/lesson-auto-end.ts`, every minute; retention hourly): student reminder 30 minutes before (and 24 hours when on), a student is waiting, not started 10 minutes after the start time, automatic end after everyone left, recording retention. "Michael has started your lesson. Join now." goes out when Start lesson is pressed. The older 15 minute `live_class_reminder` tick is no longer scheduled, so students get one reminder.
- Notifications: five new events (`lesson_reminder`, `lesson_reminder_day`, `lesson_started`, `student_waiting`, `lesson_not_started`) on the existing in-app, push and email channels, with a `staffIds` recipient selector for tutors.

Checked only against mocks (no live PlugNMeet, no Docker): room tokens, ending the room, push delivery. Tutor email for NTF-212 is not built (push and bell only). The "moved lesson keeps one reminder" rule uses the lesson's last created or rescheduled time; a lesson moved after its reminder was sent is not reminded again for the new time.
N8 race: PGlite runs one connection, so the SQL test makes the check immediate to show what the second mover sees; the API test shows the second move answering 409.

Verification: api vitest 1997 passed, api build pass, SQL harness `--all` pass.

## Part 3: room, branding and docking

- Lesson tools docks beside the room from 1024px; below that a Lesson tools button above the room opens it in a sheet (side drawer from 640px, bottom sheet on a phone). The room is not reloaded when the window resizes or the lesson starts.
- The room is branded for PlugNMeet's dark theme: indigo buttons (the old orange is gone), dark header, footer and side panel, the Kanvise logo and a public style sheet `web/public/plugnmeet-kanvise-dark.css` that sets colours only. Logo and style sheet addresses are HTTPS only.
- Tests check the config uses https addresses and indigo, never orange, and that the style sheet has no layout rules.
- Only checked against mocks: the real PlugNMeet client (docking with its own CSS, the style sheet selectors, whether it starts in the dark theme). See `REVIEW.md` for the fallback switch.
- The Lesson tools content is the next part; `LessonToolsHost.tsx` is only a heading for now. Last lesson goes there.
- Verification: web lint 0 errors (212 warnings, same as baseline), type-check pass, web vitest 2075 passed, web build pass.

## Issues found, for the owner

- Recorder wake-up kept. `api/src/recording/recorder-fleet.ts` still starts and stops the separate AWS recorder instance from a scheduler job every minute (T-10 minutes until 45 minutes after a Lesson). The briefing listed this file, but the owner statement covers the PlugNMeet server, not the recorder. I removed only the extra request-time wake call, so a Lesson started with Start now can wait up to a minute for the scheduler tick. Nothing in `infra/plugnmeet-recorder/` was touched.
- Deployment config that depended on waking (not changed, per the rules): the API environment may still set `PLUGNMEET_WORKER_CONTROL_ENABLED`, `AZURE_SUBSCRIPTION_ID`, `AZURE_PLUGNMEET_RESOURCE_GROUP`, `AZURE_PLUGNMEET_VM_NAME`, `AZURE_LIVEKIT_RESOURCE_GROUP`, `AZURE_LIVEKIT_VM_NAME` and `AZURE_MANAGEMENT_ACCESS_TOKEN`. The code no longer reads them. The API VM's managed identity role "Virtual Machine Contributor" on the classroom VM is no longer needed and could be removed.
- Code and docs conflict: `docs/design/redesign/07-classroom.md` (lines 21, 70, 103) still describes "Waking the classroom server" and "Getting your classroom ready". The code now follows the owner decision; the spec needs the rows removed.
- `docs/deviations.md` DEV-PNM-002 and DEV-TRK-028-05 mention worker control and VM wake. They were left as history because only closing rows is allowed.
- `docs/engineering/CODE_AUDIT_LEDGER.md` still names `PreparingClassroom`; it is an audit record and was not edited.

## Owner questions

1. Should the recorder instance also run all the time? That would let the recorder fleet job and its scheduler tick go too.
2. May the spec rows about waking in `07-classroom.md` be deleted in a docs change?
