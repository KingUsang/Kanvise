// Screenshots for the fix/second-invitations PR: the invitation screens for a person who must sign in to
// answer (21 AU-07, 09 SA-01, 19 TM-11), the new-person and invalid-link screens of the real /invite page
// (API answers faked in the browser), the account switcher with two accounts (01 SH-07),
// a waiting person in the Students list (06 STU-01) and the import check on a phone (06 STU-04).
//
// Not a Playwright test: the file name has no .spec/.test suffix, so neither `npm test` (vitest
// excludes e2e/) nor the staging Playwright config picks it up.
//
// 1. Build and start the web app with NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1 (the flag is read at build
//    time) and the dummy NEXT_PUBLIC_* values from .github/workflows/verify.yml.
// 2. From web/: BASE_URL=http://localhost:3131 node e2e/screenshots/fix-second-invitations.mjs
//    Optional: ONLY=name1,name2 to retake some shots.
//
// Output: docs/design/screenshots/fix-second-invitations/<role>-<state>-<width>.png
// The previews use sample data (no network, no account, no staging login).
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.resolve(here, '../../../docs/design/screenshots/fix-second-invitations')
const base = process.env.BASE_URL || 'http://localhost:3131'
const only = process.env.ONLY ? process.env.ONLY.split(',') : null

const heights = { 360: 780, 768: 1024, 1280: 900 }
const widths = [360, 768, 1280]

const url = (role, state) => `/design-preview/invite?role=${role}&state=${state}`
const shots = []
const add = (role, state, options = {}) => shots.push({ name: `${role}-${state}`, url: url(role, state), ...options })

// The real /invite page, with the preview answer faked in the browser (no API, no database). Used for the
// screens that have no design preview state: a person who sets a password (new person) and a bad link.
const invitePage = `/invite?token=${'a'.repeat(64)}`
const fakePreview = (status, body) => async (page) => {
  await page.route('**/auth/invitation/preview', (route) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }))
}

// AU-07 / SA-01: the role is the invited role (tutor, admin = team member, student).
for (const state of ['au-07-signed-in-tutor', 'au-07-signed-out-sign-in', 'au-07-wrong-account', 'au-07-accepting', 'au-07-accept-error', 'au-07-conflict', 'au-07-declined', 'au-07-expired', 'au-07-withdrawn', 'au-07-already-accepted', 'au-07-suspended', 'au-07-agency-unavailable', 'au-07-profile-not-ready', 'au-07-link-gone']) add('tutor', state)
for (const state of ['au-07-signed-in-team', 'au-07-signed-out-sign-in', 'au-07-wrong-account']) add('admin', state)
for (const state of ['au-07-signed-in-student', 'au-07-signed-out-student', 'au-07-wrong-account', 'au-07-expired', 'au-07-suspended', 'au-07-agency-unavailable', 'au-07-profile-not-ready', 'au-07-link-gone']) add('student', state)
// New person (password is set on the next page) and a link that is not valid, from the real page.
shots.push({
  name: 'tutor-au-07-new-person', url: invitePage,
  before: fakePreview(200, { data: { role: 'tutor', email: 'michael.chen@example.com', school_name: 'Science Students Academy', status: 'pending', expires_at: '2030-01-01T00:00:00Z', sign_in_required: false, metadata: { invited_by_name: 'Priya Shah' } } }),
})
shots.push({ name: 'tutor-au-07-invalid-link', url: invitePage, before: fakePreview(404, { error: { code: 'INVITATION_NOT_FOUND', message: 'Not found' } }) })
// SH-07: switcher with two accounts. Admin and tutor open the sidebar menu; a student opens the top bar one.
add('admin', 'sh-07-two-accounts')
add('tutor', 'sh-07-two-accounts')
add('student', 'sh-07-two-accounts', { run: async (page) => { await page.getByRole('button', { name: 'Choose tutoring account' }).click(); await page.getByRole('listbox').waitFor() } })
// STU-01 waiting person and STU-04 import check on phones (cards below 640 px, table from 640 px).
add('admin', 'stu-01-waiting')
add('independent', 'stu-01-waiting')
add('admin', 'stu-04-check-phone')
add('independent', 'stu-04-check-phone')

await mkdir(out, { recursive: true })
const browser = await chromium.launch()
try {
  for (const shot of shots) {
    if (only && !only.includes(shot.name)) continue
    for (const width of widths) {
      const page = await browser.newPage({ viewport: { width, height: heights[width] }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
      page.on('pageerror', (error) => console.error(`${shot.name}-${width}: page error: ${error.message}`))
      page.on('console', (message) => { if (message.type() === 'error') console.error(`${shot.name}-${width}: console error: ${message.text().slice(0, 200)}`) })
      if (shot.before) await shot.before(page)
      await page.goto(base + shot.url, { waitUntil: 'networkidle' })
      if (shot.run) await shot.run(page)
      await page.waitForTimeout(500)
      // Viewport shots: a full-page shot draws fixed bars in the middle of the page.
      await page.screenshot({ path: path.join(out, `${shot.name}-${width}.png`) })
      console.log(`${shot.name}-${width}`)
      await page.close()
    }
  }
} finally {
  await browser.close()
}
