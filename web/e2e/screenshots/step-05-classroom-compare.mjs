// Side-by-side images for the step 5 classroom PR: a Bobbin screenshot on the
// left and the matching Kanvise screenshot on the right.
//
// The Bobbin screenshots are the owner's research and are not in this branch.
// Point the script at the atlas, from web/:
//   BOBBIN_ATLAS=<path to bobbin-appatlas> node e2e/screenshots/step-05-classroom-compare.mjs
// Run step-05-classroom.mjs first.
// Output: docs/design/screenshots/05-classroom/compare/
import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const shots = path.resolve(here, '../../../docs/design/screenshots/05-classroom')
const out = path.join(shots, 'compare')
const atlas = process.env.BOBBIN_ATLAS
if (!atlas) throw new Error('Set BOBBIN_ATLAS')

// Boxes (native Bobbin pixels) that hide email addresses visible in the
// atlas screenshots, so no real address lands in the repo.
const masks = {}

/** [output name, title, Bobbin file, Kanvise file] (names from 05 and 09 "Checked against Bobbin") */
const pairs = [
  ['classroom-pre-entry', 'Classroom before the lesson starts (07 CR-01)', `${atlas}/03-lessons/screenshots/classroom--join-dialog.png`, 'independent-cr-01-1280.png'],
  ['classroom-live', 'Classroom with Lesson tools docked beside the room (07 CR-03)', `${atlas}/03-lessons/screenshots/classroom--live.png`, 'independent-cr-03-running-1280.png'],
  ['classroom-tutor-live', 'Agency tutor in a running lesson (07 CR-03)', `${atlas}/15-tutor-role/screenshots/tutor-classroom-live--started.png`, 'tutor-cr-03-running-1280.png'],
  ['classroom-end-confirm', 'End lesson confirmation (07 CR-03)', `${atlas}/03-lessons/screenshots/classroom--end-lesson-confirmation.png`, 'independent-cr-03-end-confirm-1280.png'],
  ['classroom-ended', 'Lesson ended (07 CR-07)', `${atlas}/03-lessons/screenshots/classroom--lesson-ended.png`, 'independent-cr-07-1280.png'],
  ['classroom-student-waiting', 'Student joining from the personal link (07 CR-02)', `${atlas}/03-lessons/screenshots/classroom--invite-open.png`, 'student-cr-02-360.png'],
  ['lesson-join', 'Lesson page with Join classroom and links (05 LP-01, LP-05)', `${atlas}/03-lessons/screenshots/lesson-created--join-available.png`, 'admin-lp-05-1280.png'],
  ['lesson-session', 'Lesson page, Session tab (05 LP-02, 17)', `${atlas}/03-lessons/screenshots/sample-lesson--session.png`, 'admin-lp-02-session-1280.png'],
  ['tutor-lesson-after-live', 'Agency tutor, lesson page after the lesson (05 LP-02)', `${atlas}/15-tutor-role/screenshots/tutor-lesson-detail-after-live.png`, 'tutor-lp-02-session-1280.png'],
  ['recordings', 'Recordings (17 REC-01)', `${atlas}/09-recordings/screenshots/page--default.png`, 'admin-rec-1280.png'],
  ['recordings-expanded', 'Recordings, who came (17 REC-02)', `${atlas}/09-recordings/screenshots/recording-session--detail.png`, 'admin-rec-open-1280.png'],
  ['recordings-filter', 'Recordings filters (17 REC-03)', `${atlas}/09-recordings/screenshots/recordings--filter-open.png`, 'admin-rec-no-match-1280.png'],
  ['recordings-player', 'Recording player (17 REC-04)', `${atlas}/09-recordings/screenshots/recordings-player.png`, 'admin-rec-player-1280.png'],
  ['tutor-recordings', 'Agency tutor, Recordings (17 REC-01)', `${atlas}/15-tutor-role/screenshots/tutor-recordings--default.png`, 'tutor-rec-1280.png'],
  ['tutor-recordings-expanded', 'Agency tutor, who came (17 REC-02)', `${atlas}/15-tutor-role/screenshots/tutor-recording-session--expanded.png`, 'tutor-rec-open-1280.png'],
  ['dashboard', 'Dashboard with Join and Live now (03 DB-03, DB-08)', `${atlas}/01-dashboard/screenshots/page--default.png`, 'admin-db-classroom-1280.png'],
  ['tutor-dashboard', 'Agency tutor dashboard with Join (03 DB-03)', `${atlas}/15-tutor-role/screenshots/tutor-dashboard--default.png`, 'tutor-db-classroom-1280.png'],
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
