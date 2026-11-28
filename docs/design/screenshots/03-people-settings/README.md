# Build step 3 screenshots: students, tutors and team, settings, student app

**Captured:** Chromium (Playwright), device scale 1, viewports 360x780, 768x1024 and 1280x900, reduced motion on. Shots are the visible window, not the whole page. They come from dev-only preview pages with sample data (no database or staging login was reachable from the sandbox):

- `/design-preview/people?role=admin|independent|tutor&state=<id>` (Students 06, Tutors and Team 19, dashboard rows DB-02 and DB-05)
- `/design-preview/settings?role=admin|independent|tutor&state=<id>` (Settings 12)
- `/design-preview/student?state=<id>` (student app 09)

State ids are listed in each `page.tsx`. The previews are 404 unless the app is built with `NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1`.

## How to retake them

From `web/`, after `npm run build` and `npx next start -p 3126` with the flag set and the dummy `NEXT_PUBLIC_*` variables from `.github/workflows/verify.yml`:

```
BASE_URL=http://localhost:3126 node e2e/screenshots/step-03-people-settings.mjs
BOBBIN_ATLAS=<path to bobbin-appatlas> node e2e/screenshots/step-03-compare.mjs
```

## Files

`<area>-<role>-<state id>-<width>.png`. Roles: `admin` (agency admin, Chidi Okafor), `independent` (independent tutor), `tutor` (agency tutor, read only). Student app shots are `student-<state id>-<width>.png` (one role, the student). Not every state is shot for every role: sub-states (errors, dialogs) are taken once, as admin. Tutors and Team screens exist for agency admins only. An agency tutor sees Students (read only), Settings > PERSONAL, and the student pages. Side-by-side images with Bobbin (Bobbin left) are in `compare/`.
