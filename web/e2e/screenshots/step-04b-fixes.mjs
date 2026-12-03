// Step 4b fixes PR screenshots: the full Calendar, any-time lessons, header divider and lighter titles,
// phone top bar, Settings without Jump to, student Home and lessons.
//
// Not a Playwright test: no .spec/.test suffix. Build and start the web app with
// NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1 (static preview pages), then from web/:
//   BASE_URL=http://localhost:3126 node e2e/screenshots/step-04b-fixes.mjs
//   ONLY=name1,name2 retakes some shots. CHECKS=1 also measures horizontal overflow and
//   tap targets (under 44 px) on every page and writes docs/design/screenshots/04b-fixes/checks.log.
// Output: docs/design/screenshots/04b-fixes/<role>-<state id>-<width>.png
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.resolve(here, '../../../docs/design/screenshots/04b-fixes')
const base = process.env.BASE_URL || 'http://localhost:3126'
const only = process.env.ONLY ? process.env.ONLY.split(',') : null
const checks = process.env.CHECKS === '1'
const heights = { 360: 780, 768: 1024, 1280: 900 }

const shots = []
const add = (page, role, state, extra = '') => shots.push({ name: `${role}-${state}`, url: `/design-preview/${page}?role=${role}&state=${state}${extra}` })

// Calendar: every view and key state for the agency admin, the main views for the other roles.
for (const s of ['cal', 'cal-week', 'cal-day', 'cal-agenda', 'cal-popover', 'cal-filter', 'cal-filter-course', 'cal-overnight', 'cal-empty-day', 'cal-loading', 'cal-error', 'cal-stale']) add('calendar', 'admin', s)
for (const role of ['independent', 'tutor']) for (const s of ['cal', 'cal-week', 'cal-agenda', 'cal-popover']) add('calendar', role, s)
add('calendar', 'tutor', 'cal-filter')
// Lessons at any time, across midnight, Duplicate, Not held.
for (const s of ['lw-2-overnight', 'lw-3-overnight', 'lw-3-zones', 'lw-3-clocks', 'lw-duplicate', 'lp-03-overnight', 'lp-04-not-held']) add('lessons', 'admin', s)
for (const s of ['lw-2-overnight', 'lp-03-overnight']) add('lessons', 'independent', s)
for (const s of ['lw-2-overnight', 'lp-03-overnight']) add('lessons', 'tutor', s)
// Header divider, lighter titles, phone top bar with the logo: a list page, the dashboard and Settings.
for (const role of ['admin', 'independent', 'tutor']) {
  add('lessons', role, 'll-01')
  shots.push({ name: `${role}-db-attention`, url: `/design-preview/dashboard?role=${role}&data=attention` })
  add('settings', role, 'cfg-p')
}
add('settings', 'admin', 'cfg-list')
add('settings', 'admin', 'cfg-search')
// Student: Home with the logo top bar, second account, saved time zone.
for (const s of ['sa-03-home-lessons', 'sa-03-home-second-account', 'sa-04-saved-zone', 'sa-05-upcoming']) {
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
