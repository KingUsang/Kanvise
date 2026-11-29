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
