// Step 5 classroom PR screenshots: the classroom (pre-entry, waiting, Lesson tools docked or in a drawer, admin Lead and
// Watch, Last lesson, ended), Recordings, Live lessons, the lesson page Session tab and join links, the dashboard Join and
// Live now rows, the student Recording card, and the Calendar Week and Agenda carry-over fixes.
//
// Not a Playwright test: no .spec/.test suffix. Build and start the web app with
// NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1 (static preview pages), then from web/:
//   BASE_URL=http://localhost:3127 node e2e/screenshots/step-05-classroom.mjs
//   ONLY=name1,name2 retakes some shots. CHECKS=1 also measures horizontal overflow and
//   tap targets (under 44 px) on every page and writes docs/design/screenshots/05-classroom/checks.log.
// The classroom previews draw a placeholder where the PlugNMeet room goes: there is no PlugNMeet server in the sandbox.
// Output: docs/design/screenshots/05-classroom/<role>-<state id>-<width>.png
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.resolve(here, '../../../docs/design/screenshots/05-classroom')
const base = process.env.BASE_URL || 'http://localhost:3127'
const only = process.env.ONLY ? process.env.ONLY.split(',') : null
const checks = process.env.CHECKS === '1'
const heights = { 360: 780, 768: 1024, 1280: 900 }

const shots = []
const add = (page, role, state, extra = '', name = state) => shots.push({ name: `${role}-${name}`, url: `/design-preview/${page}?role=${role}&state=${state}${extra}` })

// Classroom (07). The independent tutor shows every tutor state; the others show what differs for them.
for (const s of [
  'cr-01', 'cr-01-loading', 'cr-01-offline', 'cr-01-unavailable', 'cr-01-opens-later', 'cr-01-consent', 'cr-01-no-recording', 'cr-01-auto-ended',
  'cr-03', 'cr-03-running', 'cr-03-welcome', 'cr-03-end-confirm', 'cr-03-notes', 'cr-03-notes-offline', 'cr-03-plan', 'cr-03-last', 'cr-03-last-empty',
  'cr-03-loading', 'cr-03-error', 'cr-03-offline', 'cr-03-elsewhere', 'cr-03-alerts', 'cr-03-consent',
  'cr-04', 'cr-05', 'cr-07', 'cr-07-nobody', 'cr-07-no-summary', 'cr-08',
]) add('classroom', 'independent', s)
add('classroom', 'independent', 'cr-03-running', '&open=1', 'cr-03-open')
for (const s of ['cr-09', 'cr-09-no-watch', 'cr-03-admin-lead', 'cr-03-admin-watch', 'cr-04-admin', 'cr-13']) add('classroom', 'admin', s)
for (const s of ['cr-01', 'cr-03-running', 'cr-03-admin-present', 'cr-03-last', 'cr-07']) add('classroom', 'tutor', s)
for (const s of ['cr-02', 'cr-02-late', 'cr-02-opens-later', 'cr-02-loading', 'cr-02-offline', 'cr-02-error', 'cr-02-link-replaced', 'cr-02-elsewhere',
  'cr-02-going-in', 'cr-02-left', 'cr-02-ended', 'cr-02-cancelled', 'cr-02-sign-in', 'cr-04-consent']) add('classroom', 'student', s)
// Recordings (17).
for (const s of ['rec', 'rec-empty', 'rec-loading', 'rec-error', 'rec-offline', 'rec-stale', 'rec-no-match', 'rec-open', 'rec-open-consent',
  'rec-open-loading', 'rec-open-error', 'rec-player', 'rec-player-error', 'rec-delete']) add('recordings', 'admin', s)
for (const role of ['independent', 'tutor']) for (const s of ['rec', 'rec-open']) add('recordings', role, s)
add('recordings', 'independent', 'rec-empty')
// Live lessons (03 DB-09), agency admins only.
for (const s of ['live', 'live-empty', 'live-loading', 'live-error', 'live-offline', 'live-stale']) add('live', 'admin', s)
// Lesson page: Join classroom, Session tab, join links (05 LP-01, LP-02, LP-05).
for (const role of ['admin', 'independent', 'tutor']) for (const s of ['lp-05', 'lp-02-live', 'lp-02-session']) add('lessons', role, s)
for (const s of ['lp-05-loading', 'lp-05-error', 'lp-05-offline', 'lp-05-other-device', 'lp-02-session-loading', 'lp-02-session-error', 'lp-02-session-not-recorded']) add('lessons', 'admin', s)
// Dashboard: Join on every lesson that has not ended, Live, Links to send, Live now (03 DB-03, DB-05, DB-08).
for (const role of ['admin', 'independent', 'tutor']) shots.push({ name: `${role}-db-classroom`, url: `/design-preview/dashboard?role=${role}&data=classroom` })
// Carry-over from step 4b fixes: Week blocks at least 44 px, no floating New lesson button on Agenda.
for (const s of ['cal-week', 'cal-agenda']) add('calendar', 'admin', s)
// Student: the Recording card on a past lesson (17 REC-08).
for (const s of ['sa-05-rec', 'sa-05-rec-missed', 'sa-05-rec-none', 'sa-05-rec-processing', 'sa-05-rec-loading', 'sa-05-rec-error']) {
  shots.push({ name: `student-${s}`, url: `/design-preview/student?state=${s}` })
}

await mkdir(out, { recursive: true })
const browser = await chromium.launch()
let failed = 0
const log = []
try {
  for (const shot of shots) {
    if (only && !only.includes(shot.name)) continue
    for (const width of [360, 768, 1280]) {
      const p = await browser.newPage({ viewport: { width, height: heights[width] }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
      p.on('pageerror', (e) => console.error(`${shot.name}-${width}: page error: ${e.message}`))
      const res = await p.goto(base + shot.url, { waitUntil: 'networkidle' })
      if (!res || res.status() >= 400) { console.error(`${shot.name}-${width}: HTTP ${res?.status()}`); failed++ }
      await p.waitForTimeout(shot.name.includes('loading') ? 100 : 400)
      await p.screenshot({ path: path.join(out, `${shot.name}-${width}.png`) })
      if (checks) {
        const r = await p.evaluate(() => {
          const root = document.documentElement
          const overflow = root.scrollWidth - root.clientWidth
          const small = []
          const sel = 'a[href], button, input:not([type=hidden]), select, textarea, [role=tab], [role=button], [role=menuitem], [role=checkbox], [role=switch]'
          for (const el of document.querySelectorAll(sel)) {
            const b = el.getBoundingClientRect()
            if (b.width === 0 || b.height === 0) continue
            const cs = getComputedStyle(el)
            if (cs.visibility === 'hidden' || cs.display === 'none') continue
            if (el.closest('[aria-hidden=true]') || el.closest('.sr-only')) continue
            if (el.tagName === 'A' && el.closest('p, li, td') && cs.display === 'inline') continue
            if (b.width < 43.5 || b.height < 43.5) small.push(`${(el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 40)} ${Math.round(b.width)}x${Math.round(b.height)}`)
          }
          return { overflow, small }
        })
        if (r.overflow > 0 || r.small.length) log.push(`${shot.name} ${width}: overflow ${r.overflow}px; small ${r.small.length}: ${[...new Set(r.small)].slice(0, 8).join(' | ')}`)
      }
      await p.close()
    }
    console.log(shot.name, 'ok')
  }
} finally {
  await browser.close()
}
if (checks) await writeFile(path.join(out, 'checks.log'), (log.length ? log : ['no overflow, no small targets']).join('\n') + '\n')
console.log('shots', shots.length, 'failed', failed, 'check lines', log.length)
