/**
 * First-class symptom triage for /help/classroom-help.
 * Written for someone in a hurry 2 minutes before a lesson starts.
 */

export type SymptomId = 'no-sound' | 'blocked-device' | 'link-issue' | 'echo-or-freeze' | 'ios-safari'

export type ClassroomSymptom = {
  id: SymptomId
  label: string
  shortHint: string
  fastestFix: string
  steps: Array<{ title: string; detail: string }>
  browserNotes?: Array<{ browser: string; steps: string }>
  followUpSlug?: string
}

export const classroomSymptoms: ClassroomSymptom[] = [
  {
    id: 'no-sound',
    label: "I can't hear anything (or they can't hear me)",
    shortHint: 'No audio either way, or microphone stays silent',
    fastestFix: 'Check whether sound works outside Kanvise first, then pick the right speaker or microphone inside the room.',
    steps: [
      {
        title: 'Test your device volume in 5 seconds',
        detail: 'Open a new browser tab and play any short video or voice note. If you cannot hear that either, turn up your device volume or unplug and reconnect your headphones.',
      },
      {
        title: 'Check the mute button inside the classroom',
        detail: 'Make sure your microphone is not muted in the bottom classroom bar. If you have Bluetooth earbuds connected, try switching to your device speakers or wired headphones.',
      },
      {
        title: 'Check the microphone selected by your browser',
        detail: 'Click the lock or tune icon next to the web address at the top of your browser and confirm Microphone is set to Allow, then reload the page.',
      },
      {
        title: 'Close other apps using your microphone',
        detail: 'Apps like WhatsApp Desktop, Zoom, Meet or FaceTime can hold onto your microphone even in the background. Close them completely, then reload your lesson.',
      },
    ],
  },
  {
    id: 'blocked-device',
    label: 'My camera or microphone is blocked',
    shortHint: 'Browser denied permission or camera stays black',
    fastestFix: 'Allow camera and microphone from the icon next to the web address, then reload. Remember: cameras always start off when you join.',
    steps: [
      {
        title: 'Remember that cameras start off on Kanvise',
        detail: 'Every lesson opens with cameras turned off by default so nobody is caught off guard. Tap the camera button in the classroom bar to turn yours on.',
      },
      {
        title: 'Change the browser permission to Allow',
        detail: 'Tap the lock or settings icon at the left edge of your browser address bar, switch Camera and Microphone to Allow, and reload the page.',
      },
      {
        title: 'Check your computer or phone privacy settings',
        detail: 'On macOS (System Settings → Privacy & Security) or Windows (Settings → Privacy & security), confirm your browser has permission to use the Camera and Microphone.',
      },
      {
        title: 'Close other tabs or apps using the webcam',
        detail: 'Most laptops only let one app use the camera at a time. Close any other video call or camera app and reload.',
      },
    ],
    browserNotes: [
      {
        browser: 'Chrome (laptop & Android)',
        steps: 'Click the tune/settings icon to the left of the address bar → toggle Camera and Microphone on → click Reload.',
      },
      {
        browser: 'Safari (iPhone, iPad & Mac)',
        steps: 'Tap the aA or page-settings icon in the address bar → Website Settings → set Camera and Microphone to Allow → reload.',
      },
      {
        browser: 'Edge & Firefox',
        steps: 'Click the lock or camera-crossed icon in the address bar → clear the Block setting for Camera/Microphone → reload.',
      },
    ],
  },
  {
    id: 'link-issue',
    label: "My join link won't open or says it's in use",
    shortHint: 'Expired link, waiting screen, or open on another device',
    fastestFix: 'Check whether the lesson has started yet, or tap Join here instead if you already opened the link on another phone or tab.',
    steps: [
      {
        title: 'If it says your tutor has not started yet',
        detail: 'Stay on that page. Kanvise checks every few seconds and lets you straight into the room as soon as your tutor starts the lesson.',
      },
      {
        title: 'If it says "already in this lesson on another device"',
        detail: 'Tap Join here instead to move the lesson to the device you are holding now. The older tab will disconnect safely.',
      },
      {
        title: 'If the link says it does not work or was replaced',
        detail: 'Personal join links are unique per student. Ask your tutor to open the lesson and send you a fresh link (using Copy or Get a new link in Lesson tools).',
      },
      {
        title: 'Open the link in Chrome or Safari, not inside WhatsApp or Instagram',
        detail: 'In-app browsers often block camera and microphone access. Copy the link and paste it straight into Google Chrome (Android/laptop) or Safari (iPhone/iPad).',
      },
    ],
    followUpSlug: 'students-joining',
  },
  {
    id: 'echo-or-freeze',
    label: 'Audio is echoing, choppy or freezing',
    shortHint: 'Weak internet, lag, or loud feedback',
    fastestFix: 'Put on headphones to stop echo immediately, and turn off your camera to keep audio clear on a weak connection.',
    steps: [
      {
        title: 'Stop echo immediately with headphones',
        detail: 'Echo happens when your microphone picks up the other person coming out of your speakers. Plugging in any headphones or earphones stops it right away.',
      },
      {
        title: 'Turn off your camera if the connection is weak',
        detail: 'Video uses most of your bandwidth. Switching your camera off while keeping audio on usually makes a choppy lesson smooth again.',
      },
      {
        title: 'Pause downloads and move closer to your router',
        detail: 'Close streaming tabs, cloud backups or large downloads on the same Wi-Fi, or switch to a steady mobile hotspot.',
      },
      {
        title: 'Reload the room cleanly if it freezes',
        detail: 'Refresh the browser tab to reconnect. Your tutor can keep the lesson running while you rejoin.',
      },
    ],
  },
  {
    id: 'ios-safari',
    label: 'Problems on iPhone, iPad or Safari',
    shortHint: 'Apple device permissions, silent switch, or in-app browser',
    fastestFix: 'Always open lesson links in Safari (not Chrome or an in-app browser on iPhone/iPad) and allow microphone access when prompted.',
    steps: [
      {
        title: 'Open the link in Safari',
        detail: 'On iPhone and iPad, Safari handles browser audio and video most reliably. If you tapped a link inside WhatsApp or Gmail, tap the Share or compass icon to Open in Safari.',
      },
      {
        title: 'Check iOS Safari permissions',
        detail: 'Open iPhone/iPad Settings → Safari → Camera & Microphone and make sure both are set to Ask or Allow (not Deny).',
      },
      {
        title: 'Check Low Power Mode and silent audio routing',
        detail: 'Turn off Low Power Mode during long lessons so iOS does not throttle video, and check Control Centre to make sure sound is not routed to a nearby Bluetooth speaker.',
      },
      {
        title: 'Keep the screen awake on mobile data',
        detail: 'Locking your phone screen can pause your microphone in Safari. Keep the browser tab visible during the lesson.',
      },
    ],
  },
]
