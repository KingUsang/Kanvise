// Screenshots for the fix/student-details-and-deletion PR:
//   STU-07 Edit student: a student who has joined (details read-only, a note, Close only), a student who has not
//   joined with the email changed (with and without the new-invite line) and an email added to a student with none;
//   CFG-D Delete a student's data: the dialog with counts, the same copy for everyone, no block;
//   SA-10 Me: the new Phone field (filled, empty, and the check on a number without a country code).
//
// Not a Playwright test: the file name has no .spec/.test suffix, so neither `npm test` (vitest
// excludes e2e/) nor the staging Playwright config picks it up.
//
// 1. Build and start the web app with NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1 (the flag is read at build
//    time) and the dummy NEXT_PUBLIC_* values from .github/workflows/verify.yml.
// 2. From web/: BASE_URL=http://localhost:3131 node e2e/screenshots/fix-student-details-and-deletion.mjs
//    Optional: ONLY=name1,name2 to retake some shots. AUDIT=1 also prints the 360 px audit (horizontal
//    overflow, targets under 44 px, em dashes, banned words) and every console or page error of each page.
//
// Output: docs/design/screenshots/fix-student-details-and-deletion/<role>-<state>-<width>.png
// The previews use sample data (no network, no account, no staging login).
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.resolve(here, '../../../docs/design/screenshots/fix-student-details-and-deletion')
const base = process.env.BASE_URL || 'http://localhost:3131'
const only = process.env.ONLY ? process.env.ONLY.split(',') : null
const audit = process.env.AUDIT === '1'

const heights = { 360: 780, 768: 1024, 1280: 900 }
const widths = [360, 768, 1280]

const shots = []
const people = (role, state) => ({ name: `${role}-${state}`, url: `/design-preview/people?role=${role}&state=${state}` })
const settings = (role, state, options = {}) => ({ name: `${role}-${state}`, url: `/design-preview/settings?role=${role}&state=${state}`, ...options })
const student = (state, options = {}) => ({ name: `student-${state}`, url: `/design-preview/student?state=${state}`, ...options })

// STU-07 Edit student. Tutors of an agency cannot edit students, so only admin and independent tutor are shot.
for (const role of ['admin', 'independent']) {
  for (const state of ['stu-07-edit-joined-locked', 'stu-07-edit-unjoined-email', 'stu-07-edit-unjoined-email-no-line']) shots.push(people(role, state))
}
shots.push(people('admin', 'stu-07-edit-add-email')) // the line that was already there, one shot to show it is unchanged

// CFG-D Delete a student's data (CFG-D is Data and privacy, admin and independent tutor). The dialog is long, so
// at phone width the viewport is taller to show the counts, the copy and the confirmation field in one image.
// The second shot has the name typed, so Delete data is on.
for (const role of ['admin', 'independent']) {
  for (const state of ['cfg-d-delete', 'cfg-d-delete-typed']) shots.push(settings(role, state, { heights: { 360: 960, 768: 1024, 1280: 900 } }))
}
// The section itself, with Delete data under the picker.
shots.push(settings('admin', 'cfg-d'))

// SA-10 Me: Phone is in the Your details card. The card sits near the top; scroll the field into view for the phone shots.
const toPhone = async (page) => { await page.getByLabel('Phone (optional)').evaluate((field) => field.scrollIntoView({ block: 'center' })) }
shots.push(student('sa-10-me', { run: toPhone }))
shots.push(student('sa-10-me-phone', { run: toPhone }))
// A number without a country code: the field's own message. Taken by typing; it has no state id of its own.
shots.push({
  name: 'student-sa-10-me-phone-error', url: '/design-preview/student?state=sa-10-me-phone',
  run: async (page) => {
    await page.getByLabel('Phone (optional)').fill('08012345678')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await page.getByText("That phone number doesn't look right. Include the country code.").waitFor()
    await toPhone(page)
  },
})

const bannedWords = /\b(learner|live class|observer|guardian|waiting room)s?\b/i
const bannedPhrases = /already use|already uses|belongs to another account|start your|own account|another account|other account|existing account|elsewhere/i

/** Runs in the page at 360 px. Interactive elements that are visible and under 44 px in either direction. */
const measure = () => {
  const visible = (element) => {
    const box = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none' && !element.closest('[aria-hidden="true"]') && !element.classList.contains('sr-only')
  }
  const small = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=option]')]
    .filter(visible)
    .map((element) => {
      const box = element.getBoundingClientRect()
      return { tag: element.tagName.toLowerCase(), text: (element.getAttribute('aria-label') || element.textContent || element.getAttribute('value') || '').trim().slice(0, 40), w: Math.round(box.width), h: Math.round(box.height), inDialog: Boolean(element.closest('[role=dialog]')), disabled: element.disabled === true }
    })
    .filter((item) => item.w < 44 || item.h < 44)
  const text = document.body.innerText
  return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, small, text }
}

const findings = []

await mkdir(out, { recursive: true })
const browser = await chromium.launch()
try {
  for (const shot of shots) {
    if (only && !only.includes(shot.name)) continue
    for (const width of widths) {
      const page = await browser.newPage({ viewport: { width, height: (shot.heights ?? heights)[width] }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
      const problems = []
      page.on('pageerror', (error) => problems.push(`page error: ${error.message}`))
      // A failed file shows up in the console without its address, so the address is taken from the response.
      page.on('response', (response) => { if (response.status() >= 400) problems.push(`${response.status()} ${new URL(response.url()).pathname}`) })
      page.on('console', (message) => { if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) problems.push(`console error: ${message.text().slice(0, 200)}`) })
      await page.goto(base + shot.url, { waitUntil: 'networkidle' })
      if (shot.run) await shot.run(page)
      await page.waitForTimeout(500)
      // Viewport shots: a full-page shot draws fixed bars in the middle of the page.
      await page.screenshot({ path: path.join(out, `${shot.name}-${width}.png`) })
      console.log(`${shot.name}-${width}`)
      if (audit) {
        for (const problem of problems) console.log(`  ${shot.name}-${width}: ${problem}`)
        if (width === 360) {
          const result = await page.evaluate(measure)
          findings.push({ name: shot.name, overflow: result.overflow, small: result.small, emDash: result.text.includes('\u2014'), banned: result.text.match(bannedWords)?.[0] ?? null, phrase: result.text.match(bannedPhrases)?.[0] ?? null })
        }
      }
      await page.close()
    }
  }
} finally {
  await browser.close()
}

if (audit) {
  console.log('\n360 px audit')
  for (const item of findings) {
    console.log(`${item.name}: overflow ${item.overflow}px, em dash ${item.emDash ? 'YES' : 'no'}, banned word ${item.banned ?? 'none'}, forbidden phrase ${item.phrase ?? 'none'}`)
    for (const small of item.small) console.log(`    under 44 px: ${small.tag} "${small.text}" ${small.w}x${small.h}${small.inDialog ? ' (in dialog)' : ''}${small.disabled ? ' (disabled)' : ''}`)
  }
}
