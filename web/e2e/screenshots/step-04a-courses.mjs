// Build step 4a PR screenshots (04 courses, 15 resources, 09 student courses).
//
// Not a Playwright test: no .spec/.test suffix. Build and start the web app with
// NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1 (static preview pages), then from web/:
//   BASE_URL=http://localhost:3126 node e2e/screenshots/step-04a-courses.mjs
//   ONLY=name1,name2 retakes some shots.
// Output: docs/design/screenshots/04a-courses/<role>-<state id>-<width>.png
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.resolve(here, '../../../docs/design/screenshots/04a-courses')
const base = process.env.BASE_URL || 'http://localhost:3126'
const only = process.env.ONLY ? process.env.ONLY.split(',') : null
const heights = { 360: 780, 768: 1024, 1280: 900 }

const courses = (role, state) => `/design-preview/courses?role=${role}&state=${state}`
const resources = (role, state) => `/design-preview/resources?role=${role}&state=${state}`
const shots = []
const add = (role, state, url) => shots.push({ name: `${role}-${state}`, url })

const list = ['crs-01', 'crs-01-loading', 'crs-01-error', 'crs-01-no-results', 'crs-01-sample', 'crs-02', 'crs-02-sample']
const wizard = ['cw-1', 'cw-1-errors', 'cw-1-trial', 'cw-2', 'cw-2-errors', 'cw-2-add-student', 'cw-2-one-to-one', 'cw-2-group', 'cw-3', 'cw-3-trial', 'cw-3-failed', 'cw-discard']
const page = ['crs-03', 'crs-03-trial', 'crs-03-archived', 'crs-03-sample', 'crs-03-loading', 'crs-03-error', 'crs-03-plan', 'crs-edit', 'crs-archive', 'crs-delete', 'crs-add-tutors', 'crs-add-students']
const plan = ['crs-04', 'crs-04-one-to-one', 'crs-04-empty', 'crs-04-draft', 'crs-04-removal', 'crs-04-review', 'crs-04-summary', 'crs-06', 'crs-06-copy', 'crs-06-copy-empty', 'crs-08']
const library = ['rs-01', 'rs-01-loading', 'rs-01-error', 'rs-01-empty', 'rs-01-folder', 'rs-01-deleted', 'rs-02', 'rs-03', 'rs-04', 'rs-06', 'crs-05', 'crs-05-empty', 'crs-05-add-menu', 'rs-01-not-shared', 'crs-05-not-shared']

for (const s of [...list, ...wizard, ...page, ...plan]) add('admin', s, courses('admin', s))
for (const s of library) add('admin', s, s.startsWith('rs-') ? resources('admin', s) : resources('admin', s))
for (const s of [...list, ...wizard.filter((x) => !x.startsWith('cw-2-add') && x !== 'cw-discard'), ...page.slice(0, 8), ...plan.slice(0, 6), 'crs-06-copy']) add('independent', s, courses('independent', s))
for (const s of ['rs-01', 'rs-01-empty', 'rs-02', 'crs-05', 'crs-05-add-menu']) add('independent', s, resources('independent', s))
// Agency tutor: read only list and course, no New course.
for (const s of ['crs-01', 'crs-01-sample', 'crs-02', 'crs-03', 'crs-04', 'crs-04-read-only', 'crs-06', 'crs-08']) add('tutor', s, courses('tutor', s))
for (const s of ['rs-01', 'crs-05', 'crs-05-read-only']) add('tutor', s, resources('tutor', s))
add('admin', 'db-02-sample', courses('admin', 'db-02-sample'))
add('independent', 'setup-sample', '/design-preview/setup?sample=1')

await mkdir(out, { recursive: true })
const browser = await chromium.launch()
let failed = 0
try {
  for (const shot of shots) {
    if (only && !only.includes(shot.name)) continue
    for (const width of [360, 768, 1280]) {
      const p = await browser.newPage({ viewport: { width, height: heights[width] }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
      p.on('pageerror', (e) => console.error(`${shot.name}-${width}: page error: ${e.message}`))
      const res = await p.goto(base + shot.url, { waitUntil: 'networkidle' })
      if (!res || res.status() >= 400) { console.error(`${shot.name}-${width}: HTTP ${res?.status()}`); failed++ }
      await p.waitForTimeout(shot.name.endsWith('loading') ? 100 : 400)
      await p.screenshot({ path: path.join(out, `${shot.name}-${width}.png`) })
      await p.close()
    }
    console.log(shot.name, 'ok')
  }
} finally {
  await browser.close()
}
console.log('shots', shots.length, 'failed', failed)
