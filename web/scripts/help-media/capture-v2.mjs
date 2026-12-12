/**
 * Repeatable Playwright capture script for Kanvise Help Centre v2:
 *  - Full-context 1280x800 screenshots (full sidebar + page chrome, zero awkward cropping)
 *  - Exact percentage bounding-box measurement for pixel-accurate UI highlight overlays
 *  - Short 6-8s silent WebM walkthrough clips with a clean visual click pointer
 *
 * Usage:
 *   1. Start the web app with design previews enabled:
 *        $env:NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW='1'
 *        $env:NEXT_PUBLIC_SUPABASE_URL='http://127.0.0.1:54321'
 *        $env:NEXT_PUBLIC_SUPABASE_ANON_KEY='preview-anon-key'
 *        $env:NEXT_PUBLIC_API_URL='http://127.0.0.1:54321'
 *        npm run dev --workspace=web -- -p 3105 -H 127.0.0.1
 *   2. Run from repo root:
 *        node web/scripts/help-media/capture-v2.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..', '..', '..')
const SHOT_DIR = path.join(ROOT, 'web', 'public', 'help', 'screenshots', 'v2')
const CLIP_DIR = path.join(ROOT, 'web', 'public', 'help', 'clips')
const BASE_URL = process.env.HELP_SCREENSHOT_BASE_URL || 'http://127.0.0.1:3105'
const VIEWPORT = { width: 1280, height: 800 }

const HIDE_DEV_BADGE_CSS =
  'nextjs-portal, [data-nextjs-dialog-overlay], #__next-build-watcher { display: none !important; }'

const SHOTS = [
  {
    id: 'tour-home',
    path: '/design-preview/dashboard?role=admin&data=attention',
    waitForText: 'Today',
    measure: [
      { key: 'nav_tutors', role: 'link', name: 'Tutors' },
      { key: 'nav_students', role: 'link', name: 'Students' },
      { key: 'nav_team', role: 'link', name: 'Team' },
    ],
  },
  {
    id: 'tour-calendar',
    path: '/design-preview/calendar?role=admin',
    waitForText: 'Calendar',
  },
  {
    id: 'tour-lessons',
    path: '/design-preview/lessons?role=admin&state=ll-01',
    waitForText: 'Lessons',
  },
  {
    id: 'tour-courses',
    path: '/design-preview/courses?role=admin&state=crs-01',
    waitForText: 'Courses',
  },
  {
    id: 'tour-students',
    path: '/design-preview/people?role=admin&state=stu-01',
    waitForText: 'Add student',
    measure: [{ key: 'btn_add_student', role: 'button', name: 'Add student' }],
  },
  {
    id: 'tour-tutors',
    path: '/design-preview/people?role=admin&state=tm-01',
    waitForText: 'Add tutor',
    measure: [{ key: 'btn_add_tutor', role: 'button', name: 'Add tutor' }],
  },
  {
    id: 'tour-team',
    path: '/design-preview/people?role=admin&state=tm-07',
    waitForText: 'Add team member',
    measure: [{ key: 'btn_add_team', role: 'button', name: 'Add team member' }],
  },
  {
    id: 'tour-settings',
    path: '/design-preview/settings?role=admin',
    waitForText: 'Settings',
  },
  {
    id: 'tutors-step3-modal',
    path: '/design-preview/people?role=admin&state=tm-03',
    waitForText: 'Add tutor',
  },
  {
    id: 'tutors-step4-invited',
    path: '/design-preview/people?role=admin&state=tm-01-invited',
    waitForText: 'Invited',
    measure: [{ key: 'tab_invited', role: 'tab', name: /Invited/i }],
  },
  {
    id: 'tutors-add-me-dialog',
    path: '/design-preview/people?role=admin&state=tm-10',
    waitForText: 'tutor',
  },
  {
    id: 'team-add-member-modal',
    path: '/design-preview/people?role=admin&state=tm-08',
    waitForText: 'Add team member',
  },
  {
    id: 'students-step3-one',
    path: '/design-preview/people?role=admin&state=stu-03',
    waitForText: 'One student',
  },
  {
    id: 'students-step4-import',
    path: '/design-preview/people?role=admin&state=stu-04',
    waitForText: 'Import a list',
  },
  {
    id: 'students-step5-profile',
    path: '/design-preview/people?role=admin&state=stu-05',
    waitForText: 'Casey Davis',
  },
  {
    id: 'students-recording-confirm',
    path: '/design-preview/people?role=admin&state=stu-05-record',
    waitForText: 'consent',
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
      // try next channel
    }
  }
  throw new Error('No Chromium browser available.')
}

async function prepPage(page, url, waitForText) {
  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 })
  if (!res || res.status() >= 400) throw new Error(`HTTP ${res?.status()} loading ${url}`)
  if (waitForText) {
    await page.getByText(waitForText, { exact: false }).first().waitFor({ state: 'visible', timeout: 25_000 })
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

async function moveAndPulse(page, x, y, pauseMs = 950) {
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
  await page.waitForTimeout(650)
  await page.evaluate(() => {
    const dot = document.getElementById('kv-help-cursor')
    if (dot) dot.style.transform = 'translate(-50%, -50%) scale(0.72)'
  })
  await page.waitForTimeout(160)
  await page.evaluate(() => {
    const dot = document.getElementById('kv-help-cursor')
    if (dot) dot.style.transform = 'translate(-50%, -50%) scale(1)'
  })
  await page.waitForTimeout(pauseMs)
}

async function measureLocator(page, item) {
  const loc = item.role
    ? page.getByRole(item.role, { name: item.name }).first()
    : page.getByText(item.name, { exact: false }).first()
  const box = await loc.boundingBox().catch(() => null)
  if (!box) return null
  return {
    x: Number(((box.x / VIEWPORT.width) * 100).toFixed(1)),
    y: Number(((box.y / VIEWPORT.height) * 100).toFixed(1)),
    width: Number(((box.width / VIEWPORT.width) * 100).toFixed(1)),
    height: Number(((box.height / VIEWPORT.height) * 100).toFixed(1)),
    cx: Math.round(box.x + box.width / 2),
    cy: Math.round(box.y + box.height / 2),
  }
}

async function recordClip(browser, clipName, steps) {
  const tmpDir = path.join(CLIP_DIR, '.tmp')
  fs.mkdirSync(tmpDir, { recursive: true })
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    locale: 'en-GB',
    recordVideo: { dir: tmpDir, size: VIEWPORT },
  })
  const page = await context.newPage()
  try {
    for (const step of steps) {
      await prepPage(page, `${BASE_URL}${step.path}`, step.waitForText)
      await injectPointer(page)
      if (step.initialHold) await page.waitForTimeout(step.initialHold)
      if (step.target) {
        const box = await measureLocator(page, step.target)
        if (box) await moveAndPulse(page, box.cx, box.cy, step.pauseAfter ?? 900)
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
    // 1. Capture crisp 2x full-context 1280x800 screenshots
    const shotContext = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 2,
      reducedMotion: 'reduce',
      locale: 'en-GB',
    })
    for (const shot of SHOTS) {
      const page = await shotContext.newPage()
      await prepPage(page, `${BASE_URL}${shot.path}`, shot.waitForText)
      if (shot.measure) {
        measurements[shot.id] = {}
        for (const item of shot.measure) {
          measurements[shot.id][item.key] = await measureLocator(page, item)
        }
      }
      const outPath = path.join(SHOT_DIR, `${shot.id}.png`)
      await page.screenshot({ path: outPath })
      const kb = Math.round(fs.statSync(outPath).size / 1024)
      console.log(`Captured ${shot.id}.png (1280x800 @2x, ${kb} KB)`)
      await page.close()
    }
    await shotContext.close()

    // 2. Record short 7s walkthrough clip: Add a tutor (Dashboard -> Tutors -> Add tutor -> Invited)
    await recordClip(browser, 'add-tutor-walkthrough', [
      {
        path: '/design-preview/dashboard?role=admin&data=attention',
        waitForText: 'Today',
        initialHold: 700,
        target: { role: 'link', name: 'Tutors' },
        pauseAfter: 700,
      },
      {
        path: '/design-preview/people?role=admin&state=tm-01',
        waitForText: 'Add tutor',
        initialHold: 600,
        target: { role: 'button', name: 'Add tutor' },
        pauseAfter: 700,
      },
      {
        path: '/design-preview/people?role=admin&state=tm-03',
        waitForText: 'Add tutor',
        hold: 1800,
      },
      {
        path: '/design-preview/people?role=admin&state=tm-01-invited',
        waitForText: 'Invited',
        hold: 1500,
      },
    ])

    // 3. Record short 7s walkthrough clip: Add or import students (Dashboard -> Students -> Add student -> Import)
    await recordClip(browser, 'add-student-walkthrough', [
      {
        path: '/design-preview/dashboard?role=admin&data=attention',
        waitForText: 'Today',
        initialHold: 700,
        target: { role: 'link', name: 'Students' },
        pauseAfter: 700,
      },
      {
        path: '/design-preview/people?role=admin&state=stu-01',
        waitForText: 'Add student',
        initialHold: 600,
        target: { role: 'button', name: 'Add student' },
        pauseAfter: 700,
      },
      {
        path: '/design-preview/people?role=admin&state=stu-03',
        waitForText: 'One student',
        hold: 1500,
      },
      {
        path: '/design-preview/people?role=admin&state=stu-04',
        waitForText: 'Import a list',
        hold: 1800,
      },
    ])
  } finally {
    await browser.close()
  }

  console.log('\nMeasured UI highlight boxes (% of 1280x800):')
  console.log(JSON.stringify(measurements, null, 2))
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
