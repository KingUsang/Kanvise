/**
 * Repeatable Playwright capture script for Kanvise Help Centre product screenshots.
 *
 * Usage:
 *   1. Start the web app with design previews enabled on a local port:
 *        $env:NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW="1"; npm run dev --workspace=web -- -p 3105
 *   2. Run this script from the repository root:
 *        node web/scripts/help-media/capture-screenshots.mjs
 *
 * All screenshots use invented demo fixtures from `/design-preview/*` — zero real user data.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..', '..', '..')
const OUT_DIR = path.join(ROOT, 'web', 'public', 'help', 'screenshots')
const BASE_URL = process.env.HELP_SCREENSHOT_BASE_URL || 'http://127.0.0.1:3105'

/**
 * @typedef {Object} Shot
 * @property {string} id - Output filename (without .png)
 * @property {string} path - Relative URL on local Next.js dev server
 * @property {{ width: number, height: number }} viewport
 * @property {string} [selector] - Optional locator to crop tightly around
 * @property {number} [pad] - Optional padding around selector clip (px)
 * @property {string} [waitForText] - Optional text that must be visible before capture
 * @property {(page: import('playwright').Page) => Promise<void>} [beforeShot]
 */

/** @type {Shot[]} */
const SHOTS = [
  {
    id: 'new-lesson-who-picks',
    path: '/design-preview/lessons?role=admin&state=lw-who-picks',
    viewport: { width: 1200, height: 860 },
    selector: '[role="dialog"]',
    pad: 16,
    waitForText: 'Who picks the time?',
  },
  {
    id: 'new-booking-link-student',
    path: '/design-preview/lessons?role=admin&state=lw-booking-student',
    viewport: { width: 1200, height: 900 },
    selector: '[role="dialog"]',
    pad: 16,
    waitForText: 'Lesson name',
  },
  {
    id: 'booking-link-card',
    path: '/design-preview/booking?state=tutor-paid&chrome=0',
    viewport: { width: 900, height: 680 },
    selector: 'main > div',
    pad: 20,
    waitForText: 'Booking link',
  },
  {
    id: 'availability-hours',
    path: '/design-preview/booking?state=hours&chrome=0',
    viewport: { width: 900, height: 900 },
    selector: 'main > div',
    pad: 20,
    waitForText: 'Set your hours',
  },
  {
    id: 'public-booking-page',
    path: '/design-preview/booking?state=pick-time&chrome=0',
    viewport: { width: 960, height: 760 },
    selector: 'main',
    pad: 0,
    waitForText: 'Trial lesson',
  },
  {
    id: 'payments-overview',
    path: '/design-preview/booking?state=payments-overview&chrome=0',
    viewport: { width: 1100, height: 880 },
    selector: 'main > div',
    pad: 24,
    waitForText: 'Ada Okafor Tutoring',
  },
  {
    id: 'payments-links',
    path: '/design-preview/booking?state=payments-links&chrome=0',
    viewport: { width: 1100, height: 760 },
    selector: 'main > div',
    pad: 24,
    waitForText: 'New payment link',
  },
  {
    id: 'lesson-summary-editor',
    path: '/design-preview/lessons?role=admin&state=sm-01',
    viewport: { width: 1200, height: 860 },
    selector: 'main',
    pad: 0,
    waitForText: 'What we covered',
  },
  {
    id: 'course-page-tabs',
    path: '/design-preview/courses?role=admin&state=crs-03',
    viewport: { width: 1200, height: 820 },
    selector: 'main',
    pad: 0,
    waitForText: 'Course plan',
  },
  {
    id: 'students-list-import',
    path: '/design-preview/people?role=admin&state=stu-04',
    viewport: { width: 1200, height: 860 },
    selector: '[role="dialog"]',
    pad: 16,
    waitForText: 'Import a list',
  },
  {
    id: 'tutors-team-list',
    path: '/design-preview/people?role=admin&state=tm-01',
    viewport: { width: 1200, height: 780 },
    selector: 'main',
    pad: 0,
    waitForText: 'Add tutor',
  },
  {
    id: 'classroom-pre-entry',
    path: '/design-preview/classroom?role=admin&state=cr-01',
    viewport: { width: 1000, height: 720 },
    selector: 'main',
    pad: 0,
    waitForText: 'Start lesson',
  },
  {
    id: 'classroom-lesson-tools',
    path: '/design-preview/classroom?role=admin&state=cr-03-running&open=1',
    viewport: { width: 1200, height: 780 },
    clip: { x: 0, y: 0, width: 320, height: 780 },
    waitForText: 'End lesson',
  },
  {
    id: 'lesson-student-links',
    path: '/design-preview/lessons?role=admin&state=lp-01',
    viewport: { width: 1200, height: 860 },
    selector: 'main',
    pad: 0,
    waitForText: 'Alex Thompson',
  },
  {
    id: 'student-home-join',
    path: '/design-preview/student?state=sa-03-home-live',
    viewport: { width: 390, height: 760 },
    waitForText: 'Join lesson',
  },
  {
    id: 'student-homework-handin',
    path: '/design-preview/student?state=sa-06-homework',
    viewport: { width: 390, height: 920 },
    waitForText: 'Hand in',
  },
]

function readPngSize(filePath) {
  const buf = fs.readFileSync(filePath)
  const width = buf.readUInt32BE(16)
  const height = buf.readUInt32BE(20)
  return { width, height }
}

async function launchBrowser() {
  for (const options of [{ headless: true }, { headless: true, channel: 'chrome' }, { headless: true, channel: 'msedge' }]) {
    try {
      return await chromium.launch(options)
    } catch {
      // Try next installed Chromium channel
    }
  }
  throw new Error('No Chromium browser available. Run `npx playwright install chromium` or install Chrome/Edge.')
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  const browser = await launchBrowser()
  const context = await browser.newContext({
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
    locale: 'en-GB',
  })

  const only = process.argv.slice(2)
  const shots = only.length > 0 ? SHOTS.filter((s) => only.includes(s.id)) : SHOTS
  const results = []
  try {
    for (const shot of shots) {
      const page = await context.newPage()
      page.on('pageerror', (err) => console.error(`[pageerror ${shot.id}]`, err.message))
      await page.setViewportSize(shot.viewport)
      const url = `${BASE_URL}${shot.path}`
      const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 })
      if (!res || res.status() >= 400) {
        throw new Error(`HTTP ${res?.status()} loading ${url}`)
      }
      if (shot.waitForText) {
        await page.getByText(shot.waitForText, { exact: false }).first().waitFor({ state: 'visible', timeout: 25_000 })
      }
      if (shot.beforeShot) {
        await shot.beforeShot(page)
      }
      await page.addStyleTag({ content: 'nextjs-portal, [data-nextjs-dialog-overlay], #__next-build-watcher { display: none !important; }' })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(250)

      const outPath = path.join(OUT_DIR, `${shot.id}.png`)
      if (shot.clip) {
        await page.screenshot({ path: outPath, clip: shot.clip })
      } else if (shot.selector) {
        const locator = page.locator(shot.selector).first()
        const box = await locator.boundingBox()
        if (!box) throw new Error(`Could not measure ${shot.selector} on ${shot.path}`)
        const pad = shot.pad ?? 0
        const clip = {
          x: Math.max(0, Math.floor(box.x - pad)),
          y: Math.max(0, Math.floor(box.y - pad)),
          width: Math.min(shot.viewport.width, Math.ceil(box.width + pad * 2)),
          height: Math.min(shot.viewport.height, Math.ceil(box.height + pad * 2)),
        }
        await page.screenshot({ path: outPath, clip })
      } else {
        await page.screenshot({ path: outPath })
      }

      const { width, height } = readPngSize(outPath)
      const kb = Math.round(fs.statSync(outPath).size / 1024)
      // Store CSS pixel dimensions (half of 2x Retina bitmap)
      results.push({ id: shot.id, width: Math.round(width / 2), height: Math.round(height / 2), kb })
      console.log(`Captured ${shot.id}.png (${Math.round(width / 2)}x${Math.round(height / 2)} @2x, ${kb} KB)`)
      await page.close()
    }
  } finally {
    await browser.close()
  }

  console.log('\nSummary JSON:')
  console.log(JSON.stringify(results, null, 2))
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
