/**
 * Captures full-context screenshots + 3 short walkthrough clips for the remaining 5 Help Centre collections:
 *  - Lessons, Booking & Summaries
 *  - Payments & Payouts
 *  - Courses, Homework & Quizzes
 *  - Classroom & Troubleshooting
 *  - For Students
 *
 * Usage (with dev server running on port 3000):
 *   node web/scripts/help-media/capture-v2-part2.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..', '..', '..')
const SHOT_DIR = path.join(ROOT, 'web', 'public', 'help', 'screenshots', 'v2')
const CLIP_DIR = path.join(ROOT, 'web', 'public', 'help', 'clips')
const BASE_URL = process.env.HELP_SCREENSHOT_BASE_URL || 'http://127.0.0.1:3000'
const DESKTOP = { width: 1280, height: 800 }

const HIDE_DEV_BADGE_CSS =
  'nextjs-portal, [data-nextjs-dialog-overlay], #__next-build-watcher { display: none !important; }'

const SHOTS = [
  {
    id: 'lessons-new-who-picks',
    path: '/design-preview/lessons?role=admin&state=lw-who-picks',
    viewport: DESKTOP,
    waitForText: 'Who picks the time?',
  },
  {
    id: 'lessons-repeat-series',
    path: '/design-preview/lessons?role=admin&state=lw-2-repeat',
    viewport: DESKTOP,
    waitForText: 'Repeat',
  },
  {
    id: 'lessons-review',
    path: '/design-preview/lessons?role=admin&state=lw-3',
    viewport: DESKTOP,
    waitForText: 'Review',
  },
  {
    id: 'booking-new-student',
    path: '/design-preview/lessons?role=admin&state=lw-booking-student',
    viewport: DESKTOP,
    waitForText: 'Who teaches?',
  },
  {
    id: 'booking-links-page',
    path: '/design-preview/booking?state=shell-booking-links&chrome=0',
    viewport: DESKTOP,
    waitForText: 'New booking link',
    measure: [{ key: 'btn_new_booking', role: 'button', name: 'New booking link' }],
  },
  {
    id: 'booking-public-page',
    path: '/design-preview/booking?state=pick-time&chrome=0',
    viewport: DESKTOP,
    waitForText: 'Trial lesson',
  },
  {
    id: 'availability-calendly',
    path: '/design-preview/booking?state=shell-hours&chrome=0',
    viewport: DESKTOP,
    waitForText: 'Connect Calendly',
    measure: [{ key: 'btn_calendly', role: 'button', name: 'Connect Calendly' }],
  },
  {
    id: 'summary-editor-full',
    path: '/design-preview/lessons?role=admin&state=sm-01',
    viewport: DESKTOP,
    waitForText: 'What we covered',
    measure: [
      { key: 'btn_preview', role: 'button', name: 'Preview' },
      { key: 'btn_complete', role: 'button', name: 'Complete' },
    ],
  },
  {
    id: 'summary-preview-dialog',
    path: '/design-preview/lessons?role=admin&state=sm-04-preview',
    viewport: DESKTOP,
    waitForText: 'Preview',
  },
  {
    id: 'payments-intro-full',
    path: '/design-preview/booking?state=payments-intro&chrome=0',
    viewport: DESKTOP,
    waitForText: 'Add bank account',
    measure: [{ key: 'btn_add_bank', role: 'button', name: 'Add bank account' }],
  },
  {
    id: 'payments-overview-full',
    path: '/design-preview/booking?state=payments-overview&chrome=0',
    viewport: DESKTOP,
    waitForText: 'Ada Okafor Tutoring',
    measure: [{ key: 'btn_new_payment_link', role: 'button', name: 'New payment link' }],
  },
  {
    id: 'payments-links-full',
    path: '/design-preview/booking?state=payments-links&chrome=0',
    viewport: DESKTOP,
    waitForText: 'WAEC Physics Intensive',
  },
  {
    id: 'payments-public-checkout',
    path: '/design-preview/booking?state=pay&chrome=0',
    viewport: DESKTOP,
    waitForText: 'Maths lesson',
  },
  {
    id: 'course-page-full',
    path: '/design-preview/courses?role=admin&state=crs-03',
    viewport: DESKTOP,
    waitForText: 'Course plan',
  },
  {
    id: 'course-plan-full',
    path: '/design-preview/courses?role=admin&state=crs-04',
    viewport: DESKTOP,
    waitForText: 'Algebra 1',
  },
  {
    id: 'work-homework-list',
    path: '/design-preview/work?view=homework-list',
    viewport: DESKTOP,
    waitForText: 'Homework',
  },
  {
    id: 'work-quiz-page',
    path: '/design-preview/work?view=quiz-sent',
    viewport: DESKTOP,
    waitForText: 'Quizzes',
  },
  {
    id: 'resources-library-full',
    path: '/design-preview/resources?role=admin',
    viewport: DESKTOP,
    waitForText: 'Resources',
  },
  {
    id: 'classroom-tools-full',
    path: '/design-preview/classroom?role=admin&state=cr-03-running&open=1',
    viewport: DESKTOP,
    waitForText: 'End lesson',
    measure: [{ key: 'btn_end_lesson', role: 'button', name: 'End lesson' }],
  },
  {
    id: 'lesson-personal-links-full',
    path: '/design-preview/lessons?role=admin&state=lp-01',
    viewport: DESKTOP,
    waitForText: 'Alex Thompson',
  },
  {
    id: 'student-home-live-mobile',
    path: '/design-preview/student?state=sa-03-home-live',
    viewport: { width: 390, height: 780 },
    waitForText: 'Join lesson',
    measure: [{ key: 'btn_join_lesson', role: 'link', name: 'Join lesson' }],
  },
  {
    id: 'student-homework-mobile',
    path: '/design-preview/student?state=sa-06-homework',
    viewport: { width: 390, height: 900 },
    waitForText: 'Hand in',
    measure: [{ key: 'btn_hand_in', role: 'button', name: 'Hand in' }],
  },
]

async function launchBrowser() {
  for (const options of [
    { headless: true },
    { headless: true, channel: 'chrome' },
    { headless: true, channel: 'msedge' },
  ]) {
    try {
      return await chromium.launch(options)
    } catch {
      // try next
    }
  }
  throw new Error('No Chromium browser available.')
}

async function prepPage(page, url, waitForText) {
  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 })
  if (!res || res.status() >= 400) throw new Error(`HTTP ${res?.status()} loading ${url}`)
  if (waitForText) {
    await page.getByText(waitForText, { exact: false }).locator('visible=true').first().waitFor({ state: 'visible', timeout: 25_000 })
  }
  await page.addStyleTag({ content: HIDE_DEV_BADGE_CSS })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
}

async function injectPointer(page) {
  await page.evaluate(() => {
    if (document.getElementById('kv-help-cursor')) return
    const dot = document.createElement('div')
    dot.id = 'kv-help-cursor'
    Object.assign(dot.style, {
      position: 'fixed',
      left: '640px',
      top: '400px',
      width: '26px',
      height: '26px',
      borderRadius: '9999px',
      background: 'rgba(194, 102, 39, 0.92)',
      border: '3px solid #ffffff',
      boxShadow: '0 4px 14px rgba(29, 25, 64, 0.35)',
      transform: 'translate(-50%, -50%) scale(1)',
      transition: 'left 550ms cubic-bezier(0.22, 1, 0.36, 1), top 550ms cubic-bezier(0.22, 1, 0.36, 1), transform 140ms ease',
      zIndex: '2147483647',
      pointerEvents: 'none',
    })
    document.body.appendChild(dot)
  })
}

async function moveAndPulse(page, x, y, pauseMs = 850) {
  await injectPointer(page)
  await page.evaluate(
    ([px, py]) => {
      const dot = document.getElementById('kv-help-cursor')
      if (dot) {
        dot.style.left = `${px}px`
        dot.style.top = `${py}px`
      }
    },
    [x, y],
  )
  await page.waitForTimeout(600)
  await page.evaluate(() => {
    const dot = document.getElementById('kv-help-cursor')
    if (dot) dot.style.transform = 'translate(-50%, -50%) scale(0.72)'
  })
  await page.waitForTimeout(150)
  await page.evaluate(() => {
    const dot = document.getElementById('kv-help-cursor')
    if (dot) dot.style.transform = 'translate(-50%, -50%) scale(1)'
  })
  await page.waitForTimeout(pauseMs)
}

async function measureLocator(page, item, vp) {
  const loc = item.role
    ? page.getByRole(item.role, { name: item.name }).first()
    : page.getByText(item.name, { exact: false }).first()
  const box = await loc.boundingBox().catch(() => null)
  if (!box) return null
  return {
    x: Number(((box.x / vp.width) * 100).toFixed(1)),
    y: Number(((box.y / vp.height) * 100).toFixed(1)),
    width: Number(((box.width / vp.width) * 100).toFixed(1)),
    height: Number(((box.height / vp.height) * 100).toFixed(1)),
    cx: Math.round(box.x + box.width / 2),
    cy: Math.round(box.y + box.height / 2),
  }
}

async function recordClip(browser, clipName, steps) {
  const tmpDir = path.join(CLIP_DIR, '.tmp')
  fs.mkdirSync(tmpDir, { recursive: true })
  const context = await browser.newContext({
    viewport: DESKTOP,
    deviceScaleFactor: 1,
    locale: 'en-GB',
    recordVideo: { dir: tmpDir, size: DESKTOP },
  })
  const page = await context.newPage()
  try {
    for (const step of steps) {
      await prepPage(page, `${BASE_URL}${step.path}`, step.waitForText)
      await injectPointer(page)
      if (step.initialHold) await page.waitForTimeout(step.initialHold)
      if (step.target) {
        const box = await measureLocator(page, step.target, DESKTOP)
        if (box) await moveAndPulse(page, box.cx, box.cy, step.pauseAfter ?? 800)
      } else if (step.hold) {
        await page.waitForTimeout(step.hold)
      }
    }
  } finally {
    const video = page.video()
    await context.close()
    if (video) {
      const savedPath = await video.path()
      const finalPath = path.join(CLIP_DIR, `${clipName}.webm`)
      fs.copyFileSync(savedPath, finalPath)
      fs.rmSync(savedPath, { force: true })
      const kb = Math.round(fs.statSync(finalPath).size / 1024)
      console.log(`Recorded ${clipName}.webm (${kb} KB)`)
    }
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

async function main() {
  fs.mkdirSync(SHOT_DIR, { recursive: true })
  fs.mkdirSync(CLIP_DIR, { recursive: true })
  const browser = await launchBrowser()
  const measurements = {}

  try {
    const context = await browser.newContext({
      deviceScaleFactor: 2,
      reducedMotion: 'reduce',
      locale: 'en-GB',
    })

    for (const shot of SHOTS) {
      const page = await context.newPage()
      await page.setViewportSize(shot.viewport)
      await prepPage(page, `${BASE_URL}${shot.path}`, shot.waitForText)
      if (shot.measure) {
        measurements[shot.id] = {}
        for (const item of shot.measure) {
          measurements[shot.id][item.key] = await measureLocator(page, item, shot.viewport)
        }
      }
      const outPath = path.join(SHOT_DIR, `${shot.id}.png`)
      await page.screenshot({ path: outPath })
      const kb = Math.round(fs.statSync(outPath).size / 1024)
      console.log(`Captured ${shot.id}.png (${shot.viewport.width}x${shot.viewport.height}, ${kb} KB)`)
      await page.close()
    }
    await context.close()

    await recordClip(browser, 'schedule-lesson-walkthrough', [
      { path: '/design-preview/dashboard?role=admin&data=attention', waitForText: 'Today', initialHold: 600, target: { role: 'button', name: 'Schedule lesson' }, pauseAfter: 600 },
      { path: '/design-preview/lessons?role=admin&state=lw-who-picks', waitForText: 'Who picks the time?', hold: 1600 },
      { path: '/design-preview/lessons?role=admin&state=lw-2-repeat', waitForText: 'Repeat', hold: 1500 },
      { path: '/design-preview/lessons?role=admin&state=lw-3', waitForText: 'Review', hold: 1500 },
    ])

    await recordClip(browser, 'booking-link-walkthrough', [
      { path: '/design-preview/booking?state=shell-booking-links&chrome=0', waitForText: 'New booking link', initialHold: 600, target: { role: 'button', name: 'New booking link' }, pauseAfter: 600 },
      { path: '/design-preview/lessons?role=admin&state=lw-booking-student', waitForText: 'Who teaches?', hold: 1800 },
      { path: '/design-preview/booking?state=pick-time&chrome=0', waitForText: 'Trial lesson', hold: 1800 },
    ])

    await recordClip(browser, 'payment-link-walkthrough', [
      { path: '/design-preview/booking?state=payments-overview&chrome=0', waitForText: 'New payment link', initialHold: 600, target: { role: 'button', name: 'New payment link' }, pauseAfter: 600 },
      { path: '/design-preview/booking?state=payments-links&chrome=0', waitForText: 'WAEC Physics Intensive', hold: 1600 },
      { path: '/design-preview/booking?state=pay&chrome=0', waitForText: 'Maths lesson', hold: 1800 },
    ])
  } finally {
    await browser.close()
  }

  console.log('\nMeasurements:')
  console.log(JSON.stringify(measurements, null, 2))
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
