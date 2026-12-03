// Side-by-side images for the build step 4a PR: a Bobbin screenshot on the
// left and the matching Kanvise screenshot on the right.
//
// The Bobbin screenshots are the owner's research and are not in this branch.
// Point the script at the atlas, from web/:
//   BOBBIN_ATLAS=<path to bobbin-appatlas> node e2e/screenshots/step-04a-compare.mjs
// Run step-04a-courses.mjs first.
// Output: docs/design/screenshots/04a-courses/compare/
import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const shots = path.resolve(here, '../../../docs/design/screenshots/04a-courses')
const out = path.join(shots, 'compare')
const atlas = process.env.BOBBIN_ATLAS
if (!atlas) throw new Error('Set BOBBIN_ATLAS')

// Boxes (native Bobbin pixels) that hide email addresses visible in the
// atlas screenshots, so no real address lands in the repo.
const masks = {}

/** [output name, title, Bobbin file, Kanvise file] (names from 04, 15 and 09 "Checked against Bobbin") */
const pairs = [
  ['courses-list', 'Courses list (04 CRS-01)', `${atlas}/15-tutor-role/screenshots/tutor-courses--default.png`, 'admin-crs-01-1280.png'],
  ['courses-empty-sample', 'Courses empty with sample banner (04 CRS-02)', `${atlas}/04-courses/screenshots/sample-course--summary-loaded.png`, 'admin-crs-02-sample-1280.png'],
  ['courses-tutor', 'Agency tutor Courses, no New course (04 CRS-01)', `${atlas}/15-tutor-role/screenshots/tutor-courses--default.png`, 'tutor-crs-01-1280.png'],
  ['wizard-step-1', 'New course step 1 (04 CW-1)', `${atlas}/04-courses/screenshots/new-course--step-1-filled.png`, 'admin-cw-1-1280.png'],
  ['wizard-step-2', 'New course step 2, People (04 CW-2)', `${atlas}/04-courses/screenshots/new-course--step-2-roster.png`, 'admin-cw-2-1280.png'],
  ['wizard-step-3', 'New course step 3, review (04 CW-3)', `${atlas}/04-courses/screenshots/new-course--step-3-review.png`, 'admin-cw-3-1280.png'],
  ['course-page', 'Course page (04 CRS-03)', `${atlas}/04-courses/screenshots/course-created--detail.png`, 'admin-crs-03-1280.png'],
  ['course-summary', 'Course Summary with plan card (04 CRS-03)', `${atlas}/04-courses/screenshots/sample-course--summary-loaded.png`, 'admin-crs-03-sample-1280.png'],
  ['course-plan', 'Course plan (04 CRS-04)', `${atlas}/04-courses/screenshots/sample-course--outline.png`, 'admin-crs-04-1280.png'],
  ['plan-copy', 'Copy plan from another course (04 CRS-06)', `${atlas}/15-tutor-role/screenshots/tutor-course-plan-browse.png`, 'admin-crs-06-copy-1280.png'],
  ['plan-blank', 'Start a plan (04 CRS-06)', `${atlas}/15-tutor-role/screenshots/tutor-course-plan-describe.png`, 'admin-crs-06-1280.png'],
  ['course-actions-edit', 'Edit course (04 CRS-03)', `${atlas}/15-tutor-role/screenshots/tutor-course-edit.png`, 'admin-crs-edit-1280.png'],
  ['course-delete', 'Delete course (04 CRS-03)', `${atlas}/15-tutor-role/screenshots/tutor-course-delete-confirmation.png`, 'admin-crs-delete-1280.png'],
  ['course-add-tutors', 'Add tutors (04 CRS-03)', `${atlas}/15-tutor-role/screenshots/tutor-course-add-tutor.png`, 'admin-crs-add-tutors-1280.png'],
  ['course-add-students', 'Add students (04 CRS-03)', `${atlas}/15-tutor-role/screenshots/tutor-course-add-student.png`, 'admin-crs-add-students-1280.png'],
  ['course-resources', 'Course Resources tab (15 RS-04)', `${atlas}/15-tutor-role/screenshots/tutor-course-resources-tab.png`, 'admin-crs-05-1280.png'],
  ['course-resources-add', 'Add resources to a course (15 RS-04)', `${atlas}/15-tutor-role/screenshots/tutor-course-add-resources.png`, 'admin-crs-05-add-menu-1280.png'],
  ['library', 'Resources library (15 RS-01)', `${atlas}/15-tutor-role/screenshots/tutor-resources--default.png`, 'admin-rs-01-1280.png'],
  ['library-folder', 'New folder (15 RS-03)', `${atlas}/10-resources/screenshots/new-folder--dialog.png`, 'admin-rs-03-1280.png'],
  ['library-upload', 'Upload files (15 RS-02)', `${atlas}/15-tutor-role/screenshots/tutor-resource-upload.png`, 'admin-rs-02-1280.png'],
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
