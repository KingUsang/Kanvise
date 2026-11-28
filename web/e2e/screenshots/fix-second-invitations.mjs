// Screenshots for the fix/second-invitations PR: the invitation screen for a person who already has a
// Kanvise sign-in (21 AU-07, 09 SA-01, 19 TM-11), the account switcher with two accounts (01 SH-07),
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

// AU-07 / SA-01: the role is the invited role (tutor, admin = team member, student).
for (const state of ['au-07-existing-tutor', 'au-07-signed-out-has-account', 'au-07-wrong-account', 'au-07-accepting', 'au-07-accept-error', 'au-07-conflict', 'au-07-declined', 'au-07-expired', 'au-07-withdrawn', 'au-07-already-accepted']) add('tutor', state)
for (const state of ['au-07-existing-team', 'au-07-signed-out-has-account', 'au-07-wrong-account']) add('admin', state)
for (const state of ['au-07-existing-student', 'au-07-signed-out-student', 'au-07-wrong-account', 'au-07-expired']) add('student', state)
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
