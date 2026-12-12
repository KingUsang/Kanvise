import type { HelpImageMedia } from './schema'

export type SymptomId =
  | 'no-sound'
  | 'camera-blocked'
  | 'link-not-working'
  | 'iphone-safari'
  | 'student-early'
  | 'dropped-connection'

export type ClassroomSymptomStep = {
  title: string
  detail: string
  media?: HelpImageMedia
}

export type ClassroomSymptom = {
  id: SymptomId
  label: string
  shortHint: string
  fastestFix: string
  media?: HelpImageMedia
  steps: ClassroomSymptomStep[]
  browserNotes?: Array<{ browser: string; steps: string }>
}

export const classroomSymptoms: ClassroomSymptom[] = [
  {
    id: 'no-sound',
    label: 'Nobody can hear me (or I hear nothing)',
    shortHint: 'Microphone muted, wrong headset, or browser permission blocked.',
    fastestFix: 'Check that the microphone icon inside the classroom is not crossed out, then click the lock/tune icon beside kanvise.com in your address bar and set Microphone to Allow.',
    steps: [
      {
        title: 'Unmute inside the classroom first',
        detail: 'Look at the bottom toolbar inside the classroom and make sure the microphone button is switched on.',
      },
      {
        title: 'Allow microphone in your browser',
        detail: 'Click the lock or tune icon beside the web address, set Microphone to Allow, then reload the tab.',
        media: {
          kind: 'image',
          src: '/help/screenshots/v2/help-browser-mic-permission.png',
          alt: 'Browser address bar showing the highlighted tune/lock icon beside kanvise.com, the site permissions popover with Microphone switched to Allow, and Reload page to apply.',
          width: 980,
          height: 420,
          caption: 'Click the tune or lock icon beside kanvise.com, switch Microphone to Allow, and reload once.',
        },
      },
      {
        title: 'Close other apps holding your mic',
        detail: 'Close Zoom, WhatsApp Web calls, Teams, or FaceTime — only one app can hold a microphone reliably on some laptops and phones.',
      },
      {
        title: 'Check your headset or speaker volume',
        detail: 'Unplug and reconnect Bluetooth earphones, or switch to your built-in speakers to confirm sound is coming through.',
      },
    ],
    browserNotes: [
      { browser: 'Chrome / Edge', steps: 'Click the tune/lock icon left of the URL → Microphone → Allow → Reload.' },
      { browser: 'Safari (Mac)', steps: 'Safari → Settings for This Website → Microphone → Allow → Reload.' },
      { browser: 'iPhone / iPad', steps: 'Open Settings → Safari → Microphone → Ask or Allow, then reload the lesson tab.' },
    ],
  },
  {
    id: 'camera-blocked',
    label: 'My camera is black or blocked',
    shortHint: 'Remember: Kanvise starts cameras off on purpose until you turn yours on.',
    fastestFix: 'Tap the camera button inside the classroom toolbar first. If your browser says camera blocked, allow Camera in the address bar and reload.',
    steps: [
      {
        title: 'Turn your camera on inside the room',
        detail: 'Kanvise starts every camera off by default so nobody is caught off guard. Once you enter from the Pre-entry screen, tap the camera icon in the classroom toolbar whenever you are ready.',
        media: {
          kind: 'image',
          src: '/help/screenshots/v2/help-classroom-preentry.png',
          alt: 'Kanvise Classroom Pre-entry screen showing the lesson time, Start lesson button, and recording status before entering the room.',
          width: 1100,
          height: 720,
          caption: 'Start the lesson from Pre-entry first, then turn your camera on inside the classroom toolbar.',
        },
      },
      {
        title: 'Check browser Camera permission',
        detail: 'Click the lock or tune icon beside the address bar, switch Camera to Allow, and reload the page.',
        media: {
          kind: 'image',
          src: '/help/screenshots/v2/help-browser-cam-permission.png',
          alt: 'Browser address bar showing the highlighted tune/lock icon beside kanvise.com and the site permissions popover with Camera switched to Allow.',
          width: 980,
          height: 420,
          caption: 'Allow Camera under site permissions, then reload the lesson tab.',
        },
      },
      {
        title: 'Check macOS / Windows privacy settings',
        detail: 'On Mac, open System Settings → Privacy & Security → Camera and ensure Chrome or Safari is switched on (then restart the browser).',
      },
    ],
  },
  {
    id: 'link-not-working',
    label: 'My link says replaced, expired, or open elsewhere',
    shortHint: 'Quick fixes when a join link refuses to open.',
    fastestFix: 'If you switched devices, tap "Join here instead". If it says the link was replaced, ask your tutor to send the fresh link from their lesson page.',
    steps: [
      {
        title: 'Seeing "You’re already in this lesson on another device"?',
        detail: 'Tap Join here instead. Kanvise moves you onto your current phone or laptop and disconnects the old tab cleanly.',
        media: {
          kind: 'image',
          src: '/help/screenshots/v2/help-classroom-elsewhere.png',
          alt: 'Kanvise screen reading You are already in this lesson on another device with the Join here instead button highlighted.',
          width: 1100,
          height: 720,
          highlights: [
            { x: 32.6, y: 52.5, width: 14.0, height: 6.1, label: 'Tap Join here instead', labelPosition: 'bottom' },
          ],
          caption: 'Tap Join here instead to move smoothly from a phone to a laptop (or another browser tab).',
        },
      },
      {
        title: 'Seeing "This link was replaced. Ask your tutor for the new one"?',
        detail: 'Your tutor generated a fresh personal link for security. Message them — they can copy your updated link straight from Lesson tools inside the classroom.',
        media: {
          kind: 'image',
          src: '/help/screenshots/v2/help-classroom-replaced.png',
          alt: 'Kanvise error card stating This link was replaced. Ask your tutor for the new one.',
          width: 1100,
          height: 720,
          caption: 'Old links stop working immediately once a tutor clicks Get a new link.',
        },
      },
      {
        title: 'Opened inside WhatsApp or Instagram browser',
        detail: 'Tap the ⋯ or share icon in the corner and choose Open in Chrome (Android) or Open in Safari (iPhone).',
      },
    ],
  },
  {
    id: 'iphone-safari',
    label: 'Joining on iPhone, iPad, or Safari',
    shortHint: 'Use Safari directly (not an in-app browser) for reliable audio and video.',
    fastestFix: 'Copy the lesson link and open it directly in Safari — not inside WhatsApp, Gmail, or Instagram.',
    media: {
      kind: 'image',
      src: '/help/screenshots/v2/help-iphone-safari-steps.png',
      alt: 'Two-step visual guide for iPhone: Step 1 tapping Open in Safari from WhatsApp’s in-app browser, and Step 2 tapping AA in Safari’s address bar to allow Microphone and Camera under Website Settings.',
      width: 980,
      height: 390,
      caption: 'Step 1: Open the link in Safari. Step 2: Allow Microphone and Camera in Website Settings.',
    },
    steps: [
      {
        title: 'Open the link in Safari',
        detail: 'In-app browsers inside WhatsApp or Instagram often block microphone access on iOS. Tap the Safari compass icon or copy the link into Safari.',
      },
      {
        title: 'Tap Allow when Safari asks for Microphone & Camera',
        detail: 'If you tapped Don’t Allow earlier, tap the AA / settings icon in Safari’s address bar → Website Settings → Microphone & Camera → Allow.',
      },
      {
        title: 'Check Low Power Mode & plug in earphones',
        detail: 'Turn up the side volume buttons and plug in earphones if you hear echo.',
      },
    ],
  },
  {
    id: 'student-early',
    label: 'It says my tutor has not started yet',
    shortHint: 'Stay on the page — you enter automatically as soon as your tutor starts.',
    fastestFix: 'Keep the tab open. As soon as your tutor clicks Start lesson, Kanvise brings you straight into the classroom automatically.',
    media: {
      kind: 'image',
      src: '/help/screenshots/v2/help-classroom-waiting.png',
      alt: 'Kanvise student pre-start screen showing Michael hasn’t started yet, lesson time card, and the pulsing Checking every few seconds status.',
      width: 1100,
      height: 720,
      caption: 'You do not need to keep refreshing — this screen brings you into class the moment your tutor starts.',
    },
    steps: [
      {
        title: 'Check the lesson time and time zone',
        detail: 'Kanvise shows the start time in your own time zone right on the card.',
      },
      {
        title: 'Keep the tab open',
        detail: 'The pulsing "Checking every few seconds" indicator means everything is working — you will enter automatically once your tutor starts.',
      },
    ],
  },
  {
    id: 'dropped-connection',
    label: 'Video froze or I got disconnected',
    shortHint: 'What to do on patchy Wi-Fi or mobile data.',
    fastestFix: 'Give Kanvise 10 seconds to reconnect automatically, then switch off your camera to keep audio crisp on slower data.',
    steps: [
      {
        title: 'Wait for the "Reconnecting…" banner to clear',
        detail: 'Short network blips reconnect automatically without losing your place or ending the lesson.',
        media: {
          kind: 'image',
          src: '/help/screenshots/v2/help-classroom-reconnecting.png',
          alt: 'Kanvise classroom top status banner reading Reconnecting while restoring the connection.',
          width: 1100,
          height: 640,
          caption: 'When you see Reconnecting… at the top of the classroom, give it a few seconds before reloading.',
        },
      },
      {
        title: 'If you see the offline screen, check Wi-Fi or mobile data',
        detail: 'Reconnect to Wi-Fi or toggle mobile data back on, then press Try again.',
        media: {
          kind: 'image',
          src: '/help/screenshots/v2/help-classroom-offline.png',
          alt: 'Kanvise offline screen alerting that the device has lost internet connection.',
          width: 1100,
          height: 720,
          caption: 'Once your internet returns, refresh or tap Try again to rejoin the same room.',
        },
      },
      {
        title: 'Turn off video to save bandwidth',
        detail: 'Audio uses a fraction of the data of video. Turning your camera off keeps voices clear on slower mobile connections.',
      },
    ],
  },
]
