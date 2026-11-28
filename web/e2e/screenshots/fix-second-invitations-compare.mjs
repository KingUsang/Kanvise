// Side-by-side images for the fix/second-invitations PR: a Bobbin screenshot on the left and the
// matching Kanvise screenshot on the right, at phone, tablet and desktop widths.
//
// The Bobbin screenshots are the owner's research and are not in this branch. From web/:
//   BOBBIN_ATLAS=<path to bobbin-appatlas> node e2e/screenshots/fix-second-invitations-compare.mjs
// Run fix-second-invitations.mjs first.
// Output: docs/design/screenshots/fix-second-invitations/compare/<name>-<width>.png
import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const shots = path.resolve(here, '../../../docs/design/screenshots/fix-second-invitations')
const out = path.join(shots, 'compare')
const atlas = process.env.BOBBIN_ATLAS
if (!atlas) throw new Error('Set BOBBIN_ATLAS')

// Boxes (native Bobbin pixels) that hide email addresses visible in the
// atlas screenshots, so no real address lands in the repo.
const masks = {
  'admin-account-menu--after-tutor-link.png': [[20, 706, 190, 18], [960, 298, 250, 28], [960, 350, 250, 28]],
}

const auth = (viewport, state) => `${atlas}/16-auth-responsive/screenshots/${viewport}--accept-invite--${state}.png`
// Bobbin's capture names: desktop 1440, tablet 834, mobile 390. Kanvise: 1280, 768, 360.
const viewports = [['mobile', 360], ['tablet', 768], ['desktop', 1280]]

/** [output name, title, Bobbin file for a viewport name, Kanvise file stem (width added)] */
const pairs = [
  ['invite-tutor', 'Invitation for a tutor, signed in as the invited email (AU-07; Bobbin: existing account)', (v) => auth(v, 'existing-account'), 'tutor-au-07-signed-in-tutor'],
  ['invite-team', 'Invitation to join the team, signed in as the invited email (TM-11; Bobbin: existing account)', (v) => auth(v, 'existing-account'), 'admin-au-07-signed-in-team'],
  ['invite-student', 'Invitation for a student, signed in as the invited email (SA-01; Bobbin has no student version of this state)', (v) => auth(v, 'existing-account'), 'student-au-07-signed-in-student'],
  ['invite-signed-out', 'Signed out, the invitation needs a sign-in (Bobbin has no counterpart; nearest is the existing account screen)', (v) => auth(v, 'existing-account'), 'tutor-au-07-signed-out-sign-in'],
  ['invite-new-person', 'Invitation for a person who sets a password on the next page (Bobbin: password required)', (v) => auth(v, 'password-required'), 'tutor-au-07-new-person'],
  ['invite-invalid-link', 'Invitation link that is not valid (Bobbin: invalid link)', (v) => auth(v, 'invalid-link'), 'tutor-au-07-invalid-link'],
  ['invite-declined', 'Invitation declined', (v) => auth(v, 'declined'), 'tutor-au-07-declined'],
  ['invite-expired', 'Invitation expired', (v) => auth(v, 'expired'), 'tutor-au-07-expired'],
  ['invite-withdrawn', 'Invitation withdrawn', (v) => auth(v, 'withdrawn'), 'tutor-au-07-withdrawn'],
  ['invite-already-accepted', 'Invitation already accepted', (v) => auth(v, 'already-accepted'), 'tutor-au-07-already-accepted'],
  ['switcher-admin', 'Two accounts, admin (SH-07; Bobbin has a role switch, not an account switcher)', () => `${atlas}/17-admin-tutor-role-test/screenshots/admin-account-menu--after-tutor-link.png`, 'admin-sh-07-two-accounts'],
  ['switcher-tutor', 'Two accounts, tutor and student (SH-07; Bobbin has no counterpart)', () => `${atlas}/17-admin-tutor-role-test/screenshots/admin-account-menu--after-tutor-link.png`, 'tutor-sh-07-two-accounts'],
  ['students-waiting', 'Students with a waiting person (STU-01; Bobbin has no populated list capture)', () => `${atlas}/05-students/screenshots/page--default.png`, 'admin-stu-01-waiting'],
  ['import-check-phone', 'Import check (STU-04; Bobbin has no import check, nearest is Add student)', () => `${atlas}/05-students/screenshots/add-student--step-1.png`, 'admin-stu-04-check-phone'],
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
