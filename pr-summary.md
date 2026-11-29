# Step 5: Classroom (work in progress)

## Scope

Built in this step (parts land one by one; this list is the full target):
- Classroom entry without any waking or warming screen (part 1, done).
- The rest of the classroom scope from `docs/design/redesign/07-classroom.md`, 17, 08 (SM-07) and 18, as listed in the task. Later parts will add to this list.

In scope (owner steer): CR-09 admin Lead and Watch and the Last lesson shortcut. Built in parts 2 and 4.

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
- The Lesson tools content is part 4 (`LessonToolsHost.tsx` was replaced by `LessonTools.tsx` and `useLessonTools.ts`).
- Verification: web lint 0 errors (212 warnings, same as baseline), type-check pass, web vitest 2075 passed, web build pass.

## Part 4: classroom screens (web)

Screens, all in `web/src/app/class/[id]/` unless noted. Every one has loading, error and offline states where it fetches. Controls are at least 44px, spinners and pulses stop under reduced motion, dialogs and sheets close with Close, Escape and the Back gesture, and nothing uses the banned words in 00 section 13a.

- CR-01 `PreEntry.tsx`: Start your 4:00 PM lesson, Start lesson, Enter without starting a lesson, the "Students can join from" line, the recording line with Why?, Unavailable (Try again, Contact support), ended, cancelled, not found, and offline. No waking state. Start opens the room, then calls start; Enter only opens the room. A lesson already running goes straight in with the toast "Back in your lesson."
- CR-06 after an automatic end: "This lesson ended at 4:42 PM because everyone had left." with Restart this lesson (60 minute window comes from the API).
- CR-02 `StudentWaiting.tsx`: waiting, running late (10 minutes after start), opens later with Add to calendar (an .ics data link), going in, cancelled, ended, link problems, "You're already in this lesson on another device" with Join here instead and Cancel, left, sign in. Used by a signed-in student at `/class/:id` and by a personal link at `/join/lesson/:token` (`join/lesson/[token]/LessonJoin.tsx`, public, noindex, no referrer). One connection id per tab; the page asks the API each 5 seconds and sends the waiting heartbeat.
- CR-03 `LessonTools.tsx` with state in `useLessonTools.ts` (kept above the panel, so closing the phone sheet loses nothing): first-visit welcome, header with Invite, sound and collapse (docked only, with a tab to bring it back), the Lesson card (not started with Start, Running · N min, Recording or "Not recording: Casey hasn't consented."), Lesson plan, Last lesson, Notes (autosave after 800 ms, Saved, offline and error lines, one note per lesson via `PUT /lesson-hub/:id/notes`, private-notes line), inline End lesson, Today's objectives, Students (In the lesson, Waiting to join, Left at, Not here yet; Copy link, WhatsApp, Email, Remind; "Casey's link was just opened on another device" with Get a new link), the Alerts tip (Turn on alerts, Not now), Report a concern.
- CR-04 `StudentBar.tsx` (topic, Recording dot, who is watching or leading, Report a concern, Leave lesson) and CR-05 reconnecting banner ("Reconnecting…", "You're back.") in `PlugNmeetClassroom.tsx`. The leave dialog now says Leave lesson (13a).
- CR-07 and CR-08 `LessonEnded.tsx`: Lesson ended with duration, Who came, Back to dashboard, **No summary needed** (SM-07 dialog with reason chips, then the Complete line); student "That's the end of the lesson." Students learn of the end by polling every 20 seconds.
- CR-09 `AdminJoinDialog.tsx`: Join as an admin?, Lead selected first, Watch only while the tutor is in the lesson. Lead and Watch tools: Watch is read-only (no start, end, Remind, ticking or notes editing) and has **Lead the room**. The Lesson tools line names who is watching or leading.
- CR-13 `ReportConcern.tsx`: agency admins or Kanvise support; independent tutors see support only.
- Design preview: `/design-preview/classroom?role=independent|admin|tutor|student&state=...&open=1` (404 unless `NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1`). State ids are listed in the page's header comment: cr-01..cr-13, about 90 states.

API changes made for this part (tests added):
- `live-classes.ts`: an admin who chose Watch gets a token without moderator rights; an admin who chose Lead may open the room and enters with `?takeover=1`. Both look the choice up in `lesson_join_links`.
- `lesson-classroom.ts`: state now returns `viewer`, `lesson_started_at`, `lesson_ended_at`, `concern_to_admins`; new `GET /:id/last-lesson`, `GET /:id/student-state`, `POST /:id/concern`, `POST /:id/remind/:studentId`, `POST /public/lesson-links/:token/concern`; links return `other_device_opened_at`; the student state includes who is in the room as admin.
- Report a concern is sent by email (support address or the agency's other admins, never the tutor for a student's concern). It is not stored.
- Remind (NTF-210) is a new event `lesson_remind`; migration `20261212090000_lesson_remind.sql` widens two CHECK lists (additive, rollback in header). The ledger sends it once per student per lesson, not once every 5 minutes as the spec says.

Hidden entirely (nothing in the DOM, tested): CR-10 device check and Test your microphone, REC-05 Export CSV, CR-14 Add a device, CR-12 chips and their alerts, Quick check, Set homework, Write summary, the CR-08 homework line, and Materials.

Gaps and differences, for the owner:
- Objective ticks are kept in this browser only (`localStorage`). There is no server record, so the summary step cannot show "Ticked in the lesson" yet. Needs a table or column in the summary step.
- Last lesson shows the earlier lesson's published recap text. The "What went well / What to work on" sections need the summary editor (step 6).
- The "Add yourself as a tutor first" ending of the admin dialog is not built (needs the admin's can-teach flag). Names come from the API as first names, so lines read "Chidi is watching." not the full name. Students' account waiting screen has no tutor-name avatar beyond the first letter.
- The displaced device does not yet see "You joined from another device." (the API holds the old device out only at connect time).
- Spec 07 asks the (Admin watching) suffix in the PlugNMeet name; not built, the Kanvise lines are used (the spec fallback).
- Not checked: the real PlugNMeet client, a real push subscription, real email delivery. All run against mocks. Contact support is a mailto to hello@kanvise.com.

Verification (foreground): web lint 0 errors (223 warnings, baseline 212; the new ones are `any` in tests and the same set-state-in-effect rule the codebase already trips), type-check pass, web vitest 2175 passed, api vitest 2006 passed, api build and web build pass (with `NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy`), SQL harness `--all` pass. Chromium at 360 and 1280 on about 35 preview states: no sideways scroll, no control under 44px, no banned words.

## Issues found, for the owner

- Recorder wake-up kept. `api/src/recording/recorder-fleet.ts` still starts and stops the separate AWS recorder instance from a scheduler job every minute (T-10 minutes until 45 minutes after a Lesson). The briefing listed this file, but the owner statement covers the PlugNMeet server, not the recorder. I removed only the extra request-time wake call, so a Lesson started with Start now can wait up to a minute for the scheduler tick. Nothing in `infra/plugnmeet-recorder/` was touched.
- Deployment config that depended on waking (not changed, per the rules): the API environment may still set `PLUGNMEET_WORKER_CONTROL_ENABLED`, `AZURE_SUBSCRIPTION_ID`, `AZURE_PLUGNMEET_RESOURCE_GROUP`, `AZURE_PLUGNMEET_VM_NAME`, `AZURE_LIVEKIT_RESOURCE_GROUP`, `AZURE_LIVEKIT_VM_NAME` and `AZURE_MANAGEMENT_ACCESS_TOKEN`. The code no longer reads them. The API VM's managed identity role "Virtual Machine Contributor" on the classroom VM is no longer needed and could be removed.
- Code and docs conflict: `docs/design/redesign/07-classroom.md` (lines 21, 70, 103) still describes "Waking the classroom server" and "Getting your classroom ready". The code now follows the owner decision; the spec needs the rows removed.
- `docs/deviations.md` DEV-PNM-002 and DEV-TRK-028-05 mention worker control and VM wake. They were left as history because only closing rows is allowed.
- `docs/engineering/CODE_AUDIT_LEDGER.md` still names `PreparingClassroom`; it is an audit record and was not edited.

## Owner questions

1. Should the recorder instance also run all the time? That would let the recorder fleet job and its scheduler tick go too.
2. May the spec rows about waking in `07-classroom.md` be deleted in a docs change?
