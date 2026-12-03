// Side-by-side images for the build step 4b PR: a Bobbin screenshot on the
// left and the matching Kanvise screenshot on the right.
//
// The Bobbin screenshots are the owner's research and are not in this branch.
// Point the script at the atlas, from web/:
//   BOBBIN_ATLAS=<path to bobbin-appatlas> node e2e/screenshots/step-04b-compare.mjs
// Run step-04b-lessons.mjs first.
// Output: docs/design/screenshots/04b-lessons/compare/
import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const shots = path.resolve(here, '../../../docs/design/screenshots/04b-lessons')
const out = path.join(shots, 'compare')
const atlas = process.env.BOBBIN_ATLAS
if (!atlas) throw new Error('Set BOBBIN_ATLAS')

// Boxes (native Bobbin pixels) that hide email addresses visible in the
// atlas screenshots, so no real address lands in the repo.
const masks = {}

/** [output name, title, Bobbin file, Kanvise file] (names from 05 and 09 "Checked against Bobbin") */
const pairs = [
  ['lessons-list', 'Lessons list (05 LL-01)', `${atlas}/15-tutor-role/screenshots/tutor-lessons-status-all.png`, 'admin-ll-01-1280.png'],
  ['lessons-list-default', 'Lessons list, first view (05 LL-01)', `${atlas}/03-lessons/screenshots/page--default.png`, 'independent-ll-01-1280.png'],
  ['lessons-filters', 'Lessons list with a status tab (05 LL-01)', `${atlas}/15-tutor-role/screenshots/tutor-lessons-status-canceled.png`, 'admin-ll-01-tab-not-held-1280.png'],
  ['wizard-step-1', 'New lesson step 1 (05 LW-1)', `${atlas}/15-tutor-role/screenshots/tutor-new-lesson--step-1.png`, 'admin-lw-1-1280.png'],
  ['wizard-step-2', 'New lesson step 2, topic and time (05 LW-2)', `${atlas}/15-tutor-role/screenshots/tutor-new-lesson--step-2.png`, 'admin-lw-2-1280.png'],
  ['wizard-step-3', 'New lesson step 3, review (05 LW-3)', `${atlas}/15-tutor-role/screenshots/tutor-new-lesson--step-3-review.png`, 'admin-lw-3-1280.png'],
  ['lesson-page', 'Lesson page (05 LP-01)', `${atlas}/15-tutor-role/screenshots/tutor-lesson-detail--default.png`, 'admin-lp-01-1280.png'],
  ['lesson-page-plan', 'Lesson page, plan tab (05 LP-01)', `${atlas}/03-lessons/screenshots/sample-lesson--plan.png`, 'admin-lp-01-objectives-1280.png'],
  ['lesson-page-notes', 'Lesson page, notes tab (05 LP-01)', `${atlas}/03-lessons/screenshots/sample-lesson--notes.png`, 'admin-lp-01-notes-1280.png'],
  ['calendar-month', 'Calendar, month (05 CAL-01)', `${atlas}/02-calendar/screenshots/calendar-month.png`, 'admin-cal-1280.png'],
  ['calendar-tutor', 'Calendar, agency tutor (05 CAL-01)', `${atlas}/15-tutor-role/screenshots/tutor-calendar-month.png`, 'tutor-cal-1280.png'],
  ['dashboard-tutor', 'Dashboard with lessons (03 DB-03, DB-04)', `${atlas}/15-tutor-role/screenshots/tutor-dashboard--default.png`, 'tutor-db-attention-1280.png'],
  ['student-home', 'Student Home on a phone (09 SA-03)', `${atlas}/01-dashboard/screenshots/dashboard-mobile-app.png`, 'student-sa-03-home-lessons-360.png'],
  ['student-lesson', 'Student lesson page (09 SA-05)', `${atlas}/03-lessons/screenshots/lesson-created--join-available.png`, 'student-sa-05-1280.png'],
]

const pngSize = (buffer) => [buffer.readUInt32BE(16), buffer.readUInt32BE(20)]
const dataUrl = async (file) => `data:image/png;base64,${(await readFile(file)).toString('base64')}`
const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

await mkdir(out, { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1480, height: 600 }, deviceScaleFactor: 1 })
for (const [name, title, bobbin, kanvise] of pairs) {
  const kanviseFile = path.join(shots, kanvise)
  if (!existsSync(bobbin) || !existsSync(kanviseFile)) {
    console.log(name, 'MISSING', existsSync(bobbin) ? kanvise : bobbin)
    continue
  }
  const [bobbinWidth, bobbinHeight] = pngSize(await readFile(bobbin))
  const boxes = (masks[path.basename(bobbin)] ?? []).map(([x, y, w, h]) =>
    `<div class="mask" style="left:${(x / bobbinWidth) * 100}%;top:${(y / bobbinHeight) * 100}%;width:${(w / bobbinWidth) * 100}%;height:${(h / bobbinHeight) * 100}%">email hidden</div>`).join('')
  const column = (label, src, overlay = '') => `<figure><figcaption>${label}</figcaption><div class="frame"><img src="${src}">${overlay}</div></figure>`
  await page.setContent(`<!doctype html><html><head><style>
    body { margin: 0; padding: 20px; font: 16px/1.4 system-ui, sans-serif; background: #e7e5e4; color: #1b1c1c; }
    h1 { font-size: 18px; margin: 0 0 12px; }
    .row { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; align-items: start; }
    figure { margin: 0; }
    figcaption { font-weight: 600; margin-bottom: 8px; }
    .frame { position: relative; width: fit-content; max-width: 100%; }
    .mask { position: absolute; background: #57534e; color: white; font-size: 9px; display: flex; align-items: center; justify-content: center; }
    img { display: block; max-width: 100%; height: auto; border: 1px solid #a8a29e; background: white; }
  </style></head><body><h1>${escape(title)}</h1><div class="row">
    ${column('Bobbin', await dataUrl(bobbin), boxes)}
    ${column('Kanvise', await dataUrl(kanviseFile))}
  </div></body></html>`)
  await page.waitForLoadState('load')
  await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: true })
  console.log(name, 'ok')
}
await browser.close()
