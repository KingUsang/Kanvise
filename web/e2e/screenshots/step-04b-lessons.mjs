// Build step 4b PR screenshots (05 lessons and calendar, 03 dashboard rows, 09 student lessons).
//
// Not a Playwright test: no .spec/.test suffix. Build and start the web app with
// NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1 (static preview pages), then from web/:
//   BASE_URL=http://localhost:3126 node e2e/screenshots/step-04b-lessons.mjs
//   ONLY=name1,name2 retakes some shots. CHECKS=1 also measures horizontal overflow and
//   tap targets (under 44 px) on every page and writes docs/design/screenshots/04b-lessons/checks.log.
// Output: docs/design/screenshots/04b-lessons/<role>-<state id>-<width>.png
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.resolve(here, '../../../docs/design/screenshots/04b-lessons')
const base = process.env.BASE_URL || 'http://localhost:3126'
const only = process.env.ONLY ? process.env.ONLY.split(',') : null
const checks = process.env.CHECKS === '1'
const heights = { 360: 780, 768: 1024, 1280: 900 }

const shots = []
const add = (page, role, state, extra = '') => shots.push({ name: `${role}-${state}`, url: `/design-preview/${page}?role=${role}&state=${state}${extra}` })

const lessons = ['ll-01', 'll-01-loading', 'll-01-error', 'll-01-no-results', 'll-01-empty', 'll-01-tab-not-held',
  'lw-1', 'lw-1-errors', 'lw-2', 'lw-2-plan', 'lw-2-repeat', 'lw-2-clash', 'lw-3', 'lw-3-series', 'lw-3-failed', 'lw-discard',
  'lp-01', 'lp-01-notes', 'lp-01-objectives', 'lp-01-zones', 'lp-01-series', 'lp-02-not-held', 'lp-02-awaiting', 'lp-02-cancelled-undo', 'lp-03', 'lp-03-clash', 'lp-04', 'lp-04-series',
  'lp-students', 'lp-tutor', 'lp-handoff', 'lp-loading', 'lp-error']
for (const s of lessons) add('lessons', 'admin', s)
for (const s of ['ll-01', 'll-01-empty', 'lw-1', 'lw-2', 'lw-3', 'lp-01', 'lp-02-not-held', 'lp-03', 'lp-04']) add('lessons', 'independent', s)
for (const s of ['ll-01', 'll-01-empty', 'lw-1', 'lp-01', 'lp-03', 'lp-04']) add('lessons', 'tutor', s)
for (const role of ['admin', 'independent', 'tutor']) {
  for (const s of ['cal', 'cal-empty-day']) add('calendar', role, s)
}
for (const s of ['cal-empty', 'cal-loading', 'cal-error', 'cal-stale']) add('calendar', 'admin', s)
for (const role of ['admin', 'independent', 'tutor']) shots.push({ name: `${role}-db-attention`, url: `/design-preview/dashboard?role=${role}&data=attention` })
shots.push({ name: 'admin-db-populated', url: '/design-preview/dashboard?role=admin&data=populated' })
shots.push({ name: 'independent-db-quiet-today', url: '/design-preview/dashboard?role=independent&data=quiet-today' })
shots.push({ name: 'independent-setup-some', url: '/design-preview/setup?role=independent&state=some' })
for (const s of ['sa-03-home-lessons', 'sa-03-home-lessons-loading', 'sa-04', 'sa-04-past', 'sa-04-empty', 'sa-04-loading', 'sa-04-error', 'sa-05', 'sa-05-other-zone', 'sa-05-not-held', 'sa-05-cancelled', 'sa-05-missed', 'sa-05-loading', 'sa-05-error']) {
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
