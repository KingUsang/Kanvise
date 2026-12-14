/**
 * Captures real Kanvise classroom troubleshooting screenshots (from /design-preview/classroom
 * and /design-preview/lessons) plus crisp 2x browser-permission visual reference diagrams
 * for the 60-second Classroom help troubleshooter (/help/classroom-help).
 *
 * Usage (with dev server running on port 3000):
 *   node web/scripts/help-media/capture-classroom-help.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..', '..', '..')
const SHOT_DIR = path.join(ROOT, 'web', 'public', 'help', 'screenshots', 'v2')
const BASE_URL = process.env.HELP_SCREENSHOT_BASE_URL || 'http://127.0.0.1:3000'

const HIDE_DEV_BADGE_CSS =
  'nextjs-portal, [data-nextjs-dialog-overlay], #__next-build-watcher { display: none !important; }'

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

const APP_SHOTS = [
  {
    id: 'help-classroom-preentry',
    path: '/design-preview/classroom?role=admin&state=cr-01',
    viewport: { width: 1100, height: 720 },
    waitForText: 'Start lesson',
  },
  {
    id: 'help-classroom-waiting',
    path: '/design-preview/classroom?state=cr-02',
    viewport: { width: 1100, height: 720 },
    waitForText: 'started yet',
  },
  {
    id: 'help-classroom-elsewhere',
    path: '/design-preview/classroom?state=cr-02-elsewhere',
    viewport: { width: 1100, height: 720 },
    waitForText: 'Join here instead',
    measure: [{ key: 'btn_join_here', role: 'button', name: 'Join here instead' }],
  },
  {
    id: 'help-classroom-replaced',
    path: '/design-preview/classroom?state=cr-02-link-replaced',
    viewport: { width: 1100, height: 720 },
    waitForText: 'replaced',
  },
  {
    id: 'help-classroom-reconnecting',
    path: '/design-preview/classroom?state=cr-05',
    viewport: { width: 1100, height: 640 },
    waitForText: 'Reconnecting',
  },
  {
    id: 'help-classroom-offline',
    path: '/design-preview/classroom?state=cr-02-offline',
    viewport: { width: 1100, height: 720 },
    waitForText: 'offline',
  },
]

function browserPermissionsHtml({ focus }) {
  const isMic = focus === 'mic'
  const highlightMic = isMic ? 'border:2px solid #c26627;background:#fff7f0;' : 'border:1px solid #e5e2ef;background:#ffffff;'
  const highlightCam = !isMic ? 'border:2px solid #c26627;background:#fff7f0;' : 'border:1px solid #e5e2ef;background:#ffffff;'
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  body { margin: 0; background: #f8f7fc; padding: 28px; color: #1d1940; }
  .window { max-width: 920px; margin: 0 auto; background: #fff; border: 1px solid #dcd9e6; border-radius: 16px; overflow: hidden; box-shadow: 0 12px 32px rgba(29,25,64,0.08); }
  .chrome { background: #eef0f4; padding: 12px 16px; display: flex; align-items: center; gap: 12px; border-bottom: 1px solid #dadce0; }
  .dots { display: flex; gap: 6px; }
  .dots span { width: 10px; height: 10px; border-radius: 999px; background: #c7c9d1; }
  .urlbar { flex: 1; background: #fff; border-radius: 999px; padding: 7px 14px; display: flex; align-items: center; gap: 10px; font-size: 14px; color: #3c4043; border: 1px solid #d2d5dc; position: relative; }
  .tune { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 999px; background: #fff4ec; border: 2px solid #c26627; color: #c26627; font-weight: 700; font-size: 13px; }
  .badge1 { position: absolute; left: 6px; top: -14px; background: #1d1940; color: #fff; font-size: 11px; font-weight: 600; padding: 3px 9px; border-radius: 999px; box-shadow: 0 2px 8px rgba(0,0,0,0.2); }
  .badge1 b { color: #f6b26b; margin-right: 4px; }
  .body { padding: 24px 28px 30px; display: flex; gap: 28px; align-items: flex-start; background: linear-gradient(180deg, #faf9fe 0%, #f4f2fa 100%); }
  .popover { width: 360px; background: #fff; border: 1px solid #dcd9e6; border-radius: 14px; padding: 18px; box-shadow: 0 16px 36px rgba(29,25,64,0.14); }
  .pop-title { font-size: 13px; color: #5f6368; margin: 0 0 14px; display: flex; justify-content: space-between; }
  .row { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border-radius: 10px; margin-bottom: 10px; }
  .row-left { display: flex; align-items: center; gap: 10px; font-size: 14px; font-weight: 600; }
  .toggle { width: 42px; height: 24px; border-radius: 999px; background: #2e2877; position: relative; }
  .toggle::after { content: ""; position: absolute; right: 3px; top: 3px; width: 18px; height: 18px; border-radius: 999px; background: #fff; }
  .status { font-size: 12px; color: #166534; background: #dcfce7; padding: 2px 8px; border-radius: 999px; font-weight: 600; }
  .reload { margin-top: 14px; background: #2e2877; color: #fff; border-radius: 10px; padding: 10px 14px; text-align: center; font-size: 13px; font-weight: 600; }
  .callout-col { flex: 1; padding-top: 8px; }
  .step-card { background: #fff; border: 1px solid #e5e2ef; border-radius: 12px; padding: 14px 16px; margin-bottom: 12px; }
  .step-card h3 { margin: 0 0 4px; font-size: 14px; color: #1d1940; display: flex; align-items: center; gap: 8px; }
  .num { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 999px; background: #c26627; color: #fff; font-size: 12px; font-weight: 700; }
  .step-card p { margin: 0; font-size: 13px; line-height: 1.5; color: #525066; }
</style>
</head>
<body>
  <div class="window">
    <div class="chrome">
      <div class="dots"><span></span><span></span><span></span></div>
      <div class="urlbar">
        <span class="tune">⚙</span>
        <span>kanvise.com/class/algebra-lesson</span>
      </div>
    </div>
    <div class="body">
      <div class="popover">
        <p class="pop-title"><span>Site permissions · kanvise.com</span><span>Secure</span></p>
        <div class="row" style="${highlightMic}">
          <span class="row-left">🎙 Microphone</span>
          <span style="display:flex;align-items:center;gap:8px;"><span class="status">Allow</span><span class="toggle"></span></span>
        </div>
        <div class="row" style="${highlightCam}">
          <span class="row-left">📷 Camera</span>
          <span style="display:flex;align-items:center;gap:8px;"><span class="status">Allow</span><span class="toggle"></span></span>
        </div>
        <div class="reload">↻ Reload page to apply</div>
      </div>
      <div class="callout-col">
        <div class="step-card">
          <h3><span class="num">1</span> Click the tune / lock icon</h3>
          <p>Look directly to the left of <strong>kanvise.com</strong> in your browser address bar.</p>
        </div>
        <div class="step-card">
          <h3><span class="num">2</span> Switch ${isMic ? 'Microphone' : 'Camera'} to Allow</h3>
          <p>Turn the ${isMic ? 'Microphone' : 'Camera'} switch on so Kanvise can access your device.</p>
        </div>
        <div class="step-card">
          <h3><span class="num">3</span> Reload the lesson tab</h3>
          <p>Refresh once and you will rejoin the same classroom with ${isMic ? 'audio working' : 'your camera ready'}.</p>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`
}

function iphoneSafariHtml() {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif; }
  body { margin: 0; background: #f8f7fc; padding: 28px; color: #1d1940; }
  .grid { max-width: 920px; margin: 0 auto; display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
  .phone { background: #fff; border: 1px solid #dcd9e6; border-radius: 22px; overflow: hidden; box-shadow: 0 12px 30px rgba(29,25,64,0.08); }
  .bar { background: #f3f2f8; padding: 14px 18px; border-bottom: 1px solid #e5e2ef; display: flex; align-items: center; justify-content: space-between; font-size: 14px; font-weight: 600; }
  .content { padding: 18px; }
  .pill { display: inline-flex; align-items: center; gap: 6px; background: #1d1940; color: #fff; font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 999px; margin-bottom: 12px; }
  .pill b { color: #f6b26b; }
  .sheet { border: 1px solid #e5e2ef; border-radius: 14px; overflow: hidden; background: #faf9fe; }
  .item { padding: 13px 16px; border-bottom: 1px solid #e5e2ef; font-size: 14px; display: flex; justify-content: space-between; align-items: center; }
  .item:last-child { border-bottom: none; }
  .focus { background: #fff7f0; border: 2px solid #c26627 !important; border-radius: 12px; font-weight: 600; color: #1d1940; }
  .note { margin: 12px 0 0; font-size: 13px; line-height: 1.5; color: #525066; }
</style>
</head>
<body>
  <div class="grid">
    <div class="phone">
      <div class="bar"><span>WhatsApp / In-app browser</span><span>⋯</span></div>
      <div class="content">
        <span class="pill"><b>Step 1</b> Leave WhatsApp’s mini-browser</span>
        <div class="sheet">
          <div class="item"><span>Copy link</span><span>📋</span></div>
          <div class="item focus"><span>Open in Safari</span><span>🧭</span></div>
          <div class="item"><span>Share…</span><span>↑</span></div>
        </div>
        <p class="note">Tap the Safari compass icon or <strong>⋯ → Open in Safari</strong> (or <strong>Open in Chrome</strong> on Android) before joining.</p>
      </div>
    </div>
    <div class="phone">
      <div class="bar"><span>AA &nbsp; kanvise.com</span><span>↻</span></div>
      <div class="content">
        <span class="pill"><b>Step 2</b> Allow Microphone & Camera in Safari</span>
        <div class="sheet">
          <div class="item"><span>Website Settings</span><span>⚙</span></div>
          <div class="item focus"><span>Microphone</span><span style="color:#166534;">Allow ✓</span></div>
          <div class="item focus" style="margin-top:6px;"><span>Camera</span><span style="color:#166534;">Allow ✓</span></div>
        </div>
        <p class="note">Tap <strong>AA</strong> (or the settings icon) in Safari’s address bar, open <strong>Website Settings</strong>, and set Microphone & Camera to <strong>Allow</strong>.</p>
      </div>
    </div>
  </div>
</body>
</html>`
}

async function main() {
  fs.mkdirSync(SHOT_DIR, { recursive: true })
  const browser = await launchBrowser()
  const measurements = {}

  try {
    const context = await browser.newContext({
      deviceScaleFactor: 2,
      reducedMotion: 'reduce',
      locale: 'en-GB',
    })

    // 1. Real Kanvise classroom preview screens
    for (const shot of APP_SHOTS) {
      const page = await context.newPage()
      await page.setViewportSize(shot.viewport)
      const res = await page.goto(`${BASE_URL}${shot.path}`, { waitUntil: 'domcontentloaded', timeout: 45_000 })
      if (!res || res.status() >= 400) throw new Error(`HTTP ${res?.status()} on ${shot.path}`)
      if (shot.waitForText) {
        await page.getByText(shot.waitForText, { exact: false }).first().waitFor({ state: 'visible', timeout: 25_000 })
      }
      await page.addStyleTag({ content: HIDE_DEV_BADGE_CSS })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(250)

      if (shot.measure) {
        measurements[shot.id] = {}
        for (const item of shot.measure) {
          const box = await page.getByRole(item.role, { name: item.name }).first().boundingBox().catch(() => null)
          if (box) {
            measurements[shot.id][item.key] = {
              x: Number(((box.x / shot.viewport.width) * 100).toFixed(1)),
              y: Number(((box.y / shot.viewport.height) * 100).toFixed(1)),
              width: Number(((box.width / shot.viewport.width) * 100).toFixed(1)),
              height: Number(((box.height / shot.viewport.height) * 100).toFixed(1)),
            }
          }
        }
      }

      const outPath = path.join(SHOT_DIR, `${shot.id}.png`)
      await page.screenshot({ path: outPath })
      console.log(`Captured ${shot.id}.png (${shot.viewport.width}x${shot.viewport.height})`)
      await page.close()
    }

    // 2. Crisp 2x browser & iPhone Safari permission reference visuals
    const diagrams = [
      { id: 'help-browser-mic-permission', html: browserPermissionsHtml({ focus: 'mic' }), width: 980, height: 420 },
      { id: 'help-browser-cam-permission', html: browserPermissionsHtml({ focus: 'cam' }), width: 980, height: 420 },
      { id: 'help-iphone-safari-steps', html: iphoneSafariHtml(), width: 980, height: 390 },
    ]
    for (const d of diagrams) {
      const page = await context.newPage()
      await page.setViewportSize({ width: d.width, height: d.height })
      await page.setContent(d.html, { waitUntil: 'load' })
      const outPath = path.join(SHOT_DIR, `${d.id}.png`)
      await page.screenshot({ path: outPath })
      console.log(`Captured ${d.id}.png (${d.width}x${d.height})`)
      await page.close()
    }

    await context.close()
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
