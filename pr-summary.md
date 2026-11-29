# Step 5: Classroom (work in progress)

## Scope

Built in this step (parts land one by one; this list is the full target):
- Classroom entry without any waking or warming screen (part 1, done).
- The rest of the classroom scope from `docs/design/redesign/07-classroom.md`, 17, 08 (SM-07) and 18, as listed in the task. Later parts will add to this list.

Hidden, not disabled. Listed here as later work:
- CR-10 device check page (only the browser microphone prompt PlugNMeet triggers stays)
- REC-05 Export CSV
- CR-09 Watch mode (Lead only is built, Watch stays hidden)
- CR-14 Add a device
- CR-12 "Let {student} know" chips both ways, and the alerts tied to them
- Quick check in Lesson tools (and its spike)
- Last lesson shortcut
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

## Issues found, for the owner

- Recorder wake-up kept. `api/src/recording/recorder-fleet.ts` still starts and stops the separate AWS recorder instance from a scheduler job every minute (T-10 minutes until 45 minutes after a Lesson). The briefing listed this file, but the owner statement covers the PlugNMeet server, not the recorder. I removed only the extra request-time wake call, so a Lesson started with Start now can wait up to a minute for the scheduler tick. Nothing in `infra/plugnmeet-recorder/` was touched.
- Deployment config that depended on waking (not changed, per the rules): the API environment may still set `PLUGNMEET_WORKER_CONTROL_ENABLED`, `AZURE_SUBSCRIPTION_ID`, `AZURE_PLUGNMEET_RESOURCE_GROUP`, `AZURE_PLUGNMEET_VM_NAME`, `AZURE_LIVEKIT_RESOURCE_GROUP`, `AZURE_LIVEKIT_VM_NAME` and `AZURE_MANAGEMENT_ACCESS_TOKEN`. The code no longer reads them. The API VM's managed identity role "Virtual Machine Contributor" on the classroom VM is no longer needed and could be removed.
- Code and docs conflict: `docs/design/redesign/07-classroom.md` (lines 21, 70, 103) still describes "Waking the classroom server" and "Getting your classroom ready". The code now follows the owner decision; the spec needs the rows removed.
- `docs/deviations.md` DEV-PNM-002 and DEV-TRK-028-05 mention worker control and VM wake. They were left as history because only closing rows is allowed.
- `docs/engineering/CODE_AUDIT_LEDGER.md` still names `PreparingClassroom`; it is an audit record and was not edited.

## Owner questions

1. Should the recorder instance also run all the time? That would let the recorder fleet job and its scheduler tick go too.
2. May the spec rows about waking in `07-classroom.md` be deleted in a docs change?
