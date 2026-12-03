// Side-by-side images for the fix/student-details-and-deletion PR: a Bobbin screenshot on the left and the
// matching Kanvise screenshot on the right, at phone, tablet and desktop widths. Only two screens of this
// change have a Bobbin counterpart (adding an email in Edit student, and the Data section of Settings); the
// others (joined student locked, new-invite line, Delete a student's data, Phone on Me) do not, see REVIEW.md.
//
// The Bobbin screenshots are the owner's research and are not in this branch. From web/:
//   BOBBIN_ATLAS=<path to bobbin-appatlas> node e2e/screenshots/fix-student-details-and-deletion-compare.mjs
// Run fix-student-details-and-deletion.mjs first.
// Output: docs/design/screenshots/fix-student-details-and-deletion/compare/<name>-<width>.png
import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const shots = path.resolve(here, '../../../docs/design/screenshots/fix-student-details-and-deletion')
const out = path.join(shots, 'compare')
const atlas = process.env.BOBBIN_ATLAS
if (!atlas) throw new Error('Set BOBBIN_ATLAS')

// Boxes (native Bobbin pixels) that hide email addresses visible in the atlas screenshots, so no real
// address lands in the repo. In the edit shot these are the Email field and the Client field.
const masks = {
  'student--edit-email-filled.png': [[511, 538, 404, 41], [511, 658, 404, 41]],
}

// Bobbin's students and settings captures exist at 1440 px only, so all three Kanvise widths are paired with it.
const viewports = [['mobile', 360], ['tablet', 768], ['desktop', 1280]]
const students = (file) => () => `${atlas}/05-students/screenshots/${file}`
const settings = (file) => () => `${atlas}/14-settings/screenshots/${file}`

/** [output name, title, Bobbin file for a viewport name, Kanvise file stem (width added)] */
const pairs = [
  ['edit-add-email', 'Edit student, an email added to a student with none (STU-07; Bobbin: Edit with the email filled in)', students('student--edit-email-filled.png'), 'admin-stu-07-edit-add-email'],
  ['data-section', 'Settings, Data and privacy (CFG-D; Bobbin has Data export only, no delete)', settings('settings-data-export--full.png'), 'admin-cfg-d'],
]

const pngSize = (buffer) => [buffer.readUInt32BE(16), buffer.readUInt32BE(20)]
const dataUrl = async (file) => `data:image/png;base64,${(await readFile(file)).toString('base64')}`
const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

await mkdir(out, { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1480, height: 600 }, deviceScaleFactor: 1 })
for (const [pairName, title, bobbinFor, stem] of pairs) for (const [viewport, width] of viewports) {
  const name = `${pairName}-${width}`
  const bobbin = bobbinFor(viewport)
  const kanvise = `${stem}-${width}.png`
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
