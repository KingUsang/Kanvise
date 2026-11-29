# Review notes: classroom room, branding and docking (step 5, part 3)

## Docking: decision and why

**Decision.** Lesson tools sits beside the room on screens 1024px wide and up. Below that, a **Lesson tools** button above the room opens the same tools in a sheet (side drawer from 640px, bottom sheet on a phone). The code is in `web/src/app/class/[id]/ClassroomLayout.tsx`.

**Why this works.** The room's own cell is the only thing PlugNMeet sees. It is a box that fills the space beside the tools, and it has a `transform`, which makes it the containing block for PlugNMeet's fixed-position parts (toolbar, panels). So they stay inside the room area instead of covering the tools.

**What was checked, and against what.**
- Vitest, with a mocked `matchMedia`: docked at 1280, drawer at 360, the room element is the same element after a resize and after the tools content changes, no tools means the room alone, Back closes the sheet instead of asking to leave.
- Chromium (Playwright) on a static mock page that imitates PlugNMeet: an app that takes `100dvh` and a toolbar fixed to the bottom. At 1280 the tools are 320px, the room is 960px, the toolbar spans only the room. At 360 the room is 692px under a 48px bar, with no sideways scroll. Script: not committed (scratch only).
- **Not checked:** the real PlugNMeet client. There is no live PlugNMeet in this environment. Whether its own CSS and its `100vh` or `100dvh` rules behave the same inside the cell must be checked on staging. If docking misbehaves there, the fix is to set `DOCK_QUERY` in `ClassroomLayout.tsx` to a media query that never matches, which gives the drawer everywhere without other changes.

## Start lesson without reloading the room

The room is mounted by `PlugNmeetClassroom` and depends only on the server address, the token, the room and the share link. The tools content is passed in as a prop and does not appear in that list. A test changes the tools from "Not started" to "Running" and checks that the room element and `window.plugNmeetConfig` are the same objects. This is checked against mocks only. The real behaviour of Start lesson (the API call that lets students in) is built in the Lesson tools step.

## Branding

- `designCustomization` now uses indigo for buttons (`#312783`) and dark colours for the header, footer and side panel. The old orange button colour (`#994704`) is removed. A test fails if any orange value appears in the config or the style sheet.
- `custom_logo` and `custom_css_url` are `https://` addresses built from the page address. On a plain `http` page (local development) they are left out, because PlugNMeet only accepts HTTPS for both.
- The style sheet is `web/public/plugnmeet-kanvise-dark.css`. It sets colours, backgrounds and nothing else. A test fails if it contains layout properties such as `display`, `position`, `width` or `height`.
- `disableDarkMode` is now `false` so the dark theme can show. PlugNMeet applies colour options only in its light theme, so the dark colours come from the style sheet.
- **Not checked:** the style sheet selectors (`html.dark`, `.bg-primaryColor`) are based on the integration reference and PlugNMeet's class based dark mode, not on a live client. The room may need a selector or two adjusted on staging. Also not confirmed: that PlugNMeet starts in the dark theme. A person whose PlugNMeet theme preference is light will see the light theme with the indigo colours.

## Room settings

No change was needed. `enrolledRoomFeatures()` in `api/src/plugnmeet/client.ts` already has: students muted on entry, cameras not shown to other students, screen share locked for students (moderators allowed, in `provider.ts`), chat without file uploads, whiteboard and polls on, analytics on, waiting room off. "Cameras off on entry for everyone" is a PlugNMeet client setting that the config does not control. It was not changed and not checked against a live room.

## Admin name label

Not built in the PlugNMeet name. A suffix such as "(Admin watching)" would need the join token for staff, which is issued in `api/src/routes/live-classes.ts`, and the spec's fallback is the Kanvise line in Lesson tools ("Chidi Okafor is watching."). The admin mode value is already returned by the classroom state API. The line itself belongs to the Lesson tools content step.

## Removed from the room

The room page has no device check page and no Add a device. Neither was present in `web/src/app/class/[id]/`, so nothing needed deleting. The copy link button is now 44px tall.

## Leave and Back

The room already asks "Leave class?" on Back. When the tools sheet is open, Back closes the sheet and does not ask. For one second after the sheet closes by another route (its Close button) that question is also held back, because the sheet pops its own history entry then. A real Back in that second is ignored once.

## Left for the Lesson tools step

- The tools content: `LessonToolsHost.tsx` is a heading only. It is where the lesson card, Lesson plan, **Last lesson** (in scope by owner steer), Notes, Students and the admin line go.
- Tools for an admin who is not the tutor: the enter response only says `is_host`, so only the tutor gets the tools slot for now. Admin Lead and Watch need the admin mode from the classroom state API.

## Update (step 5, part 4)

`LessonToolsHost.tsx` is gone. The tools are `LessonTools.tsx` with state in `useLessonTools.ts`, rendered by `ClassroomEntry.tsx`. Admins (Lead and Watch) now get the tools slot using `admin_mode` and `viewer` from the classroom state API. See `pr-summary.md` part 4 for the gaps.

## Update (step 5, parts 5 and 6)

### Watch and Last lesson

The owner confirmed both are in scope. They are visible and not behind a flag. Server code from 13743bc and 668d7c1 is unchanged. Watch is offered in `AdminJoinDialog.tsx` only while the tutor is in the lesson; a Watch admin gets read-only Lesson tools and a PlugNMeet token without moderator rights (`adminIsWatching` in `api/src/routes/live-classes.ts`). Last lesson is a panel in `LessonTools.tsx` backed by `GET /lesson-classroom/:id/last-lesson`.

### Dashboard, lessons and recordings

- Two older tests still expected Recordings to be hidden from the sidebar (`dashboard-navigation.test.ts`, `shell-frame.test.tsx`). Recordings ships in this step, so the tests now check it is linked under Library.
- The Recordings list error now says "You're offline. Reconnect to see your recordings." when offline (`recordings-view.tsx`, `recordings-client.tsx` use `useOnline`). Live lessons, the expanded row, the Session tab and the student card already did this.
- Phone cards on Recordings have no Length column, so a running lesson showed a lone "-" in the recording slot. It now says "In progress", matching the desktop Length column (17 REC-01).
- The Live lessons title link was 24 px tall; it is now a 44 px target with the title still truncating.
- `GET /recordings/lessons/:id` returns `started_at` and `ended_at` for the Session tab line.
- Carry-over from #88 was already in 99c0f42: `MIN_BLOCK_PX = 44` in `calendar-model.ts`, and no floating New lesson button over Agenda (tests in `calendar-views.test.tsx`).

### Evidence

- New design previews: `recordings` (14 states), `live` (6), `lessons` lp-05* and lp-02-session* (9), `dashboard` `data=classroom`, `student` sa-05-rec* (7). Each has a render test.
- `checks.log` in `docs/design/screenshots/05-classroom/`: no horizontal overflow in 321 images. Small targets left are explained in that folder's README. All predate this step or sit inside 44 px labels.
- React error 418 (hydration) appears on four preview pages where a classroom dialog is open on first render. It is a preview artefact: the `Dialog` mounts on the client, and in the app these dialogs only open after load. Earlier steps' dialog previews log the same.
- Bobbin images in `compare/` were checked by eye for email addresses; none are visible, so no masks were needed.

### Migrations

`20261211090000_classroom_model.sql`, `20261212090000_lesson_remind.sql`, `20261213090000_lesson_link_shared.sql` and `20261214090000_lesson_connection_keepalive.sql` are additive, have a rollback plan in the header, and do not call `update_modified_column()` or other early-only helpers (DEV-DB-018). SQL harness `--all`: 124 migrations applied, 30 files pass.

## Update (review follow-ups)

- **Consent and the room:** the recording switch is fixed when PlugNMeet creates the room, so the stored decision is written at room creation (both paths, including start now) and then left alone. At Start lesson, if the room may record and consent is now missing, `settleRecording` ends the room, resets the lesson to scheduled with the next room number and answers 409 `RECORDING_CHANGED`. The tutor opens the room again. Students cannot be in the room yet because Start lesson has not happened. Not checked against a live PlugNMeet: that a room id can be created again after `endRoom` (the new room number avoids reusing the id).
- **Repeated Start:** once `lesson_started_at` is set, Start lesson skips `settleRecording`, so a second tab or a retry cannot close a running lesson. In the web app, `RECORDING_CHANGED` sends the tutor back to the pre-entry screen with the message, and a keep-alive answer of `held: false` returns the replaced device to the "open on another device" screen. Retention skips rows that failed earlier in the same run and reads oldest first.
- **Watch:** fails closed. The takeover route treats an admin as host, so the moderator check now uses the lesson's own tutor id. A Watch admin cannot open the room.
- **One device:** `touch_lesson_connection` refreshes the hold every 20 seconds from the open room. A closed tab on a phone can still hold the link for up to 90 seconds because `pagehide` is unreliable.
- **Auto end:** needs a tutor presence row. If the join webhook was missed the lesson is not ended automatically.
- **Downloads:** staff only.
- **Not changed, with reasons:** see "Review follow-ups" in `pr-summary.md` (retention backfill, `student_erased`, ledger repeats, query volume, in-memory rate limit, shared link secret).
