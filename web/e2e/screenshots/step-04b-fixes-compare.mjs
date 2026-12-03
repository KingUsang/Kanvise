// Side-by-side images for the step 4b fixes PR: a Bobbin screenshot on the
// left and the matching Kanvise screenshot on the right.
//
// The Bobbin screenshots are the owner's research and are not in this branch.
// Point the script at the atlas, from web/:
//   BOBBIN_ATLAS=<path to bobbin-appatlas> node e2e/screenshots/step-04b-fixes-compare.mjs
// Run step-04b-fixes.mjs first.
// Output: docs/design/screenshots/04b-fixes/compare/
import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const shots = path.resolve(here, '../../../docs/design/screenshots/04b-fixes')
const out = path.join(shots, 'compare')
const atlas = process.env.BOBBIN_ATLAS
if (!atlas) throw new Error('Set BOBBIN_ATLAS')

// Boxes (native Bobbin pixels) that hide email addresses visible in the
// atlas screenshots, so no real address lands in the repo.
const masks = {}

/** [output name, title, Bobbin file, Kanvise file] (names from 05 and 09 "Checked against Bobbin") */
const pairs = [
  ['calendar-month', 'Calendar, Month (05 CAL-04)', `${atlas}/02-calendar/screenshots/calendar-month.png`, 'admin-cal-1280.png'],
  ['calendar-week', 'Calendar, Week (05 CAL-02)', `${atlas}/02-calendar/screenshots/calendar-week.png`, 'admin-cal-week-1280.png'],
  ['calendar-day', 'Calendar, Day (05 CAL-03)', `${atlas}/02-calendar/screenshots/calendar-day.png`, 'admin-cal-day-1280.png'],
  ['calendar-filter', 'Calendar, Filter by course (05 CAL-06)', `${atlas}/02-calendar/screenshots/calendar-filter-course.png`, 'admin-cal-filter-course-1280.png'],
  ['calendar-tutor-week', 'Calendar, agency tutor, Week', `${atlas}/15-tutor-role/screenshots/tutor-calendar-week.png`, 'tutor-cal-week-1280.png'],
  ['header-lessons', 'Page header with divider and lighter title (01 SH-03), Lessons', `${atlas}/03-lessons/screenshots/page--default.png`, 'admin-ll-01-1280.png'],
  ['header-settings', 'Page header with divider and lighter title (01 SH-03), Settings', `${atlas}/14-settings/screenshots/page--default.png`, 'admin-cfg-p-1280.png'],
  ['phone-top-bar', 'Phone top bar with the logo (01 top bar), student Home', `${atlas}/01-dashboard/screenshots/dashboard-mobile-app.png`, 'student-sa-03-home-lessons-360.png'],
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
