// Build step 4b audit: axe-core, hidden-link audit and a keyboard pass over the design previews.
// Run from web/ with the preview build started: BASE_URL=http://localhost:3126 node e2e/screenshots/step-04b-audit.mjs
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { chromium } from 'playwright'

const require = createRequire(import.meta.url)
const axeSrc = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
const base = process.env.BASE_URL || 'http://localhost:3126'
const L = ['ll-01', 'll-01-loading', 'll-01-error', 'll-01-no-results', 'll-01-empty', 'll-01-tab-not-held', 'lw-1', 'lw-1-errors', 'lw-2', 'lw-2-plan', 'lw-2-repeat', 'lw-2-clash', 'lw-3', 'lw-3-series', 'lw-3-failed', 'lw-discard', 'lp-01', 'lp-01-notes', 'lp-01-zones', 'lp-01-series', 'lp-02-starting', 'lp-02-live', 'lp-02-not-held', 'lp-02-awaiting', 'lp-02-cancelled', 'lp-02-cancelled-undo', 'lp-02-complete', 'lp-03', 'lp-03-series', 'lp-03-clash', 'lp-03-failed', 'lp-04', 'lp-04-series', 'lp-04-failed', 'lp-students', 'lp-tutor', 'lp-handoff', 'lp-loading', 'lp-error', 'lp-not-found', 'lp-offline']
const targets = []
for (const role of ['admin', 'independent', 'tutor']) {
  for (const s of L) targets.push(`lessons?role=${role}&state=${s}`)
  for (const s of ['cal', 'cal-empty', 'cal-empty-day', 'cal-loading', 'cal-error', 'cal-stale']) targets.push(`calendar?role=${role}&state=${s}`)
  for (const d of ['populated', 'empty', 'quiet-today', 'loading', 'attention']) targets.push(`dashboard?role=${role}&data=${d}`)
}
targets.push('setup?role=independent&state=some', 'setup?role=admin&state=fresh')
for (const s of ['sa-03-home-lessons', 'sa-03-home-lessons-loading', 'sa-03-home-lessons-error', 'sa-04', 'sa-04-past', 'sa-04-empty', 'sa-04-loading', 'sa-04-error', 'sa-04-offline', 'sa-05', 'sa-05-done', 'sa-05-other-zone', 'sa-05-not-held', 'sa-05-cancelled', 'sa-05-missed', 'sa-05-loading', 'sa-05-error', 'sa-05-not-found']) targets.push(`student?state=${s}`)

const banned = /Join classroom|Rejoin classroom|Join now|Start anyway|Restart this lesson|Join link|Copy link|Get a new link|Before this lesson|Write summary|No summary needed|Kavi|Links to send|Live lessons|Live now|Summaries to write|Lesson summaries to write|Add to calendar/i
const bannedHref = /classroom|join|\/live|kavi|summary/i
const browser = await chromium.launch()
let axeBad = 0, hiddenBad = 0, dash = 0
const hits = []
for (const width of [360, 1280]) {
  for (const t of targets) {
    const p = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: 'reduce' })
    const res = await p.goto(`${base}/design-preview/${t}`, { waitUntil: 'networkidle' })
    if (!res || res.status() >= 400) { console.log('HTTP', res?.status(), t); await p.close(); continue }
    await p.waitForTimeout(250)
    await p.addScriptTag({ content: axeSrc })
    const v = await p.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'] })).violations.map((x) => `${x.id}:${x.nodes.length}:${x.nodes[0].target.join(' ').slice(0, 60)}`))
    const page = await p.evaluate(() => ({ text: document.body.innerText, hrefs: [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')), labels: [...document.querySelectorAll('[aria-label],[title]')].map((e) => e.getAttribute('aria-label') || e.getAttribute('title')).join('\n') }))
    const word = (page.text + '\n' + page.labels).match(banned)
    const href = page.hrefs.filter((h) => bannedHref.test(h || ''))
    if (v.length) { axeBad++; hits.push(`${width} ${t} AXE ${v.join(', ')}`) }
    if (word || href.length) { hiddenBad++; hits.push(`${width} ${t} HIDDEN ${word?.[0] ?? ''} ${href.join(',')}`) }
    if (/\u2014/.test(page.text)) { dash++; hits.push(`${width} ${t} EMDASH`) }
    await p.close()
  }
}
console.log(hits.join('\n'))
console.log(`pages ${targets.length * 2}, axe pages with violations ${axeBad}, hidden-link hits ${hiddenBad}, em dash pages ${dash}`)

// Keyboard pass: dialogs take focus, Tab stays inside, Escape closes, focus returns.
const kb = [['wizard step 1', 'lessons?role=admin&state=lw-1'], ['wizard step 2', 'lessons?role=admin&state=lw-2'], ['wizard step 3', 'lessons?role=admin&state=lw-3'], ['reschedule', 'lessons?role=admin&state=lp-03'], ['cancel', 'lessons?role=admin&state=lp-04']]
for (const width of [360, 1280]) for (const [name, url] of kb) {
  const p = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: 'reduce' })
  await p.goto(`${base}/design-preview/${url}`, { waitUntil: 'networkidle' })
  await p.waitForTimeout(300)
  const dlg = await p.evaluate(() => { const d = document.querySelector('[role=dialog]'); return d ? { name: d.getAttribute('aria-label') || d.getAttribute('aria-labelledby'), modal: d.getAttribute('aria-modal'), inside: d.contains(document.activeElement) } : null })
  let stayed = true
  const seen = new Set()
  for (let i = 0; i < 40; i++) {
    await p.keyboard.press('Tab')
    const r = await p.evaluate(() => { const d = document.querySelector('[role=dialog]'); const a = document.activeElement; const vis = a && a !== document.body ? getComputedStyle(a).outlineStyle !== 'none' || getComputedStyle(a).boxShadow !== 'none' : false; return { inside: !!d && d.contains(a), key: a ? a.tagName + (a.getAttribute('aria-label') || a.textContent || '').slice(0, 20) : '', vis } })
    if (!r.inside) stayed = false
    seen.add(r.key)
  }
  await p.keyboard.press('Escape')
  await p.waitForTimeout(300)
  const closed = await p.evaluate(() => !document.querySelector('[role=dialog]'))
  console.log(`KB ${width} ${name}: dialog ${JSON.stringify(dlg)} focusStaysInside ${stayed} distinctStops ${seen.size} escapeCloses ${closed}`)
  await p.close()
}
await browser.close()
