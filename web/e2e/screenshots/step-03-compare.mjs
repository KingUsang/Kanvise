// Side-by-side images for the build step 3 PR: a Bobbin screenshot on the
// left and the matching Kanvise screenshot on the right.
//
// The Bobbin screenshots are the owner's research and are not in this branch.
// Point the script at the atlas, from web/:
//   BOBBIN_ATLAS=<path to bobbin-appatlas> node e2e/screenshots/step-03-compare.mjs
// Run step-03-people-settings.mjs first.
// Output: docs/design/screenshots/03-people-settings/compare/
import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const shots = path.resolve(here, '../../../docs/design/screenshots/03-people-settings')
const out = path.join(shots, 'compare')
const atlas = process.env.BOBBIN_ATLAS
if (!atlas) throw new Error('Set BOBBIN_ATLAS')

// Boxes (native Bobbin pixels) that hide email addresses visible in the
// atlas screenshots, so no real address lands in the repo.
const masks = {}

/** [output name, title, Bobbin file, Kanvise file] (names from 06, 19, 12 and 09 "Checked against Bobbin") */
const pairs = [
  ['students-list-empty', 'Students, empty (06 STU-01, STU-02)', `${atlas}/05-students/screenshots/page--default.png`, 'people-admin-stu-02-1280.png'],
  ['students-list', 'Students list (Bobbin has no populated list capture)', `${atlas}/05-students/screenshots/page--default.png`, 'people-admin-stu-01-1280.png'],
  ['students-add', 'Add student (06 STU-03)', `${atlas}/05-students/screenshots/add-student--step-1.png`, 'people-admin-stu-03-1280.png'],
  ['students-detail', 'Student page (06 STU-05)', `${atlas}/05-students/screenshots/student-created--detail.png`, 'people-admin-stu-05-invited-1280.png'],
  ['students-edit', 'Edit student (06 STU-07)', `${atlas}/05-students/screenshots/student--edit-email.png`, 'people-admin-stu-07-1280.png'],
  ['students-tutor-list', 'Tutor view of Students (06 STU-01)', `${atlas}/15-tutor-role/screenshots/tutor-students--default.png`, 'people-tutor-stu-01-1280.png'],
  ['students-tutor-detail', 'Tutor view of a student (06 STU-05)', `${atlas}/15-tutor-role/screenshots/tutor-student-detail--default.png`, 'people-tutor-stu-05-1280.png'],
  ['tutors-list', 'Tutors list (19 TM-01)', `${atlas}/07-tutors/screenshots/page--default.png`, 'people-admin-tm-01-1280.png'],
  ['tutors-empty', 'Tutors empty (19 TM-02)', `${atlas}/07-tutors/screenshots/page--default.png`, 'people-admin-tm-02-empty-1280.png'],
  ['tutors-add', 'Add tutor (19 TM-03)', `${atlas}/07-tutors/screenshots/add-tutor--step-1.png`, 'people-admin-tm-03-1280.png'],
  ['tutors-detail', 'Tutor page, invite not accepted (19 TM-04)', `${atlas}/07-tutors/screenshots/tutor-created--detail.png`, 'people-admin-tm-04-invited-1280.png'],
  ['team-list', 'Team (19 TM-07)', `${atlas}/08-team/screenshots/page--default.png`, 'people-admin-tm-07-1280.png'],
  ['team-add', 'Add team member (19 TM-08)', `${atlas}/08-team/screenshots/add-team-member--dialog.png`, 'people-admin-tm-08-1280.png'],
  ['team-remove', 'Remove from team (19 TM-09)', `${atlas}/08-team/screenshots/team-remove-confirmation.png`, 'people-admin-tm-09-1280.png'],
  ['settings-overview', 'Settings (12 CFG-P)', `${atlas}/14-settings/screenshots/page--default.png`, 'settings-admin-cfg-p-1280.png'],
  ['settings-lessons', 'Lessons and classroom (12 CFG-L)', `${atlas}/14-settings/screenshots/settings-lessons--full.png`, 'settings-admin-cfg-l-1280.png'],
  ['settings-general', 'General (12 CFG-A)', `${atlas}/14-settings/screenshots/settings-general--full.png`, 'settings-admin-cfg-a-1280.png'],
  ['settings-data', 'Data and privacy (12 CFG-D)', `${atlas}/14-settings/screenshots/settings-data-export--full.png`, 'settings-admin-cfg-d-1280.png'],
  ['settings-search', 'Find a setting (12 SH-05)', `${atlas}/14-settings/screenshots/settings-search-recording.png`, 'settings-admin-cfg-search-1280.png'],
  ['settings-tutor-profile', 'Tutor profile (12 CFG-P, CFG-S)', `${atlas}/15-tutor-role/screenshots/tutor-profile--default.png`, 'settings-tutor-cfg-p-1280.png'],
  ['student-home', 'Student Home (09 SA-03; Bobbin phone app home)', `${atlas}/01-dashboard/screenshots/dashboard-mobile-app.png`, 'student-sa-03-home-360.png'],
  ['student-join', 'Join link line (09 SA-02; Kanvise has no counterpart screen)', `${atlas}/03-lessons/screenshots/lesson-created--join-available.png`, 'student-sa-01-invite-1280.png'],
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
