// Build step 3 PR screenshots (06-students, 19-tutors-and-team, 12-settings-and-team, 09-student-app).
//
// Not a Playwright test: the file name has no .spec/.test suffix, so neither
// `npm test` (vitest excludes e2e/) nor the staging Playwright config picks it up.
//
// 1. Build and start the web app with NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1
//    (the preview pages are static, so the flag must be set at build time).
// 2. From web/: BASE_URL=http://localhost:3126 node e2e/screenshots/step-03-people-settings.mjs
//    Optional: ONLY=name1,name2 to retake some shots.
//
// Output: docs/design/screenshots/03-people-settings/<area>-<role>-<state>-<width>.png
//
// The previews use sample data (no network, no account).
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.resolve(here, '../../../docs/design/screenshots/03-people-settings')
const base = process.env.BASE_URL || 'http://localhost:3126'
const only = process.env.ONLY ? process.env.ONLY.split(',') : null

const heights = { 360: 780, 768: 1024, 1280: 900 }
const widths = [360, 768, 1280]


const people = (role, state) => `/design-preview/people?role=${role}&state=${state}`
const settings = (role, state) => `/design-preview/settings?role=${role}&state=${state}`
const student = (state) => `/design-preview/student?state=${state}`

const shots = []
const add = (name, url, options = {}) => shots.push({ name, url, ...options })

// Students (06). The admin set covers every state group; independent and agency tutors get the
// screens they see differently. Sub-states (errors, dialogs) are taken once, as admin.
const adminStudent = ['stu-01', 'stu-01-loading', 'stu-01-error', 'stu-01-no-results', 'stu-01-invited', 'stu-02', 'stu-03', 'stu-03-duplicate', 'stu-04-upload', 'stu-04-check', 'stu-04-failed', 'stu-04-done', 'stu-05', 'stu-05-invited', 'stu-05-no-email', 'stu-05-record', 'stu-05-withdraw', 'stu-06', 'stu-07', 'stu-08', 'stu-09', 'stu-10', 'db-05']
for (const state of adminStudent) add(`people-admin-${state}`, people('admin', state))
for (const state of ['stu-01', 'stu-02', 'stu-03', 'stu-05', 'stu-05-no-email', 'stu-06', 'db-05']) add(`people-independent-${state}`, people('independent', state))
for (const state of ['stu-01', 'stu-02', 'stu-05', 'stu-06']) add(`people-tutor-${state}`, people('tutor', state))
// Tutors and team (19): agency admin only.
const teamStates = ['tm-01', 'tm-01-invited', 'tm-01-removed', 'tm-02-empty', 'tm-02-loading', 'tm-02-error', 'tm-03', 'tm-04', 'tm-04-invited', 'tm-04-removed', 'tm-05', 'tm-06', 'tm-06-step2', 'tm-07', 'tm-08', 'tm-09', 'tm-10', 'tm-10-stop', 'db-05-tutors', 'db-02-tutor', 'db-02-admin']
for (const state of teamStates) add(`people-admin-${state}`, people('admin', state))
// Settings (12): admin, independent, agency tutor (PERSONAL only).
const settingsStates = ['cfg-list', 'cfg-loading', 'cfg-error', 'cfg-p', 'cfg-s', 'cfg-s-email', 'cfg-s-email-wrong', 'cfg-t', 'cfg-l', 'cfg-a', 'cfg-d', 'cfg-d-delete', 'cfg-search', 'cfg-search-empty']
for (const state of settingsStates) add(`settings-admin-${state}`, settings('admin', state))
for (const state of ['cfg-list', 'cfg-p', 'cfg-s', 'cfg-t', 'cfg-l', 'cfg-a', 'cfg-d']) add(`settings-independent-${state}`, settings('independent', state))
for (const state of ['cfg-list', 'cfg-p', 'cfg-s']) add(`settings-tutor-${state}`, settings('tutor', state))
// Student app (09).
const studentApp = ['sa-01-invite', 'sa-01-password', 'sa-01-expired', 'sa-01-welcome', 'sa-03-home', 'sa-03-home-answered', 'sa-03-home-loading', 'sa-03-home-error', 'sa-09-list', 'sa-09-empty', 'sa-10-me', 'sa-10-me-tutors', 'sa-10-me-install', 'sa-10-me-iphone']
for (const state of studentApp) add(`student-${state}`, student(state))

await mkdir(out, { recursive: true })
const browser = await chromium.launch()
try {
  for (const shot of shots) {
    if (only && !only.includes(shot.name)) continue
    for (const width of widths) {
      const page = await browser.newPage({ viewport: { width, height: heights[width] }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
      page.on('pageerror', (error) => console.error(`${shot.name}-${width}: page error: ${error.message}`))
      await page.goto(base + shot.url, { waitUntil: 'networkidle' })
      if (shot.run) await shot.run(page)
      // Let animations settle; reduced motion already removes most.
      await page.waitForTimeout(shot.name.endsWith('loading') ? 100 : 500)
      const file = path.join(out, `${shot.name}-${width}.png`)
      if (shot.scrollToEnd) {
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
        await page.waitForTimeout(200)
      }
      // Viewport shots: a full-page shot draws the fixed bars in the middle of
      // the page, which looks like overlap that a person never sees.
      await page.screenshot({ path: file })
      console.log(`${shot.name}-${width}`)
      await page.close()
    }
  }
} finally {
  await browser.close()
}
