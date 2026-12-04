// The browser configuration Kanvise hands to the PlugNMeet client, kept apart from
// the component so tests can check it without mounting a room.

export const KANVISE_ROOM_COLOURS = {
  indigo: '#312783',
  indigoDeep: '#180d62',
  lightBg: '#fbf9f8',
  lightSurface: '#ffffff',
  lightRaised: '#f2f0f4',
  lightText: '#27242d',
  lightMuted: '#474551',
} as const

export const ROOM_CSS_PATH = '/plugnmeet-kanvise-dark.css'
export const ROOM_LOGO_PATH = '/kanvise_logo_small_blue.png'

export type PlugNmeetBrand = {
  primary_color: string
  primary_btn_bg_color: string
  primary_btn_text_color: string
  secondary_color: string
  secondary_btn_bg_color: string
  secondary_btn_text_color: string
  header_bg_color: string
  footer_bg_color: string
  footer_icon_bg_color: string
  footer_icon_color: string
  side_panel_bg_color: string
  background_color: string
  custom_logo?: string
  custom_css_url?: string
}

/** PlugNMeet only accepts HTTPS addresses for its logo and style sheet, so a plain http page (local development) leaves them out. */
function httpsAsset(origin: string, path: string): string | undefined {
  const base = origin.replace(/\/$/, '')
  return /^https:\/\//.test(base) ? `${base}${path}` : undefined
}

/**
 * PlugNMeet's `designCustomization` color keys style the Light theme; Dark theme overrides
 * live in `plugnmeet-kanvise-dark.css`, which overrides PlugNMeet's dark theme variables under `body.dark`
 * (PlugNMeet sets its dark class on <body>, from the device setting and its own header switch).
 */
export function buildDesignCustomization(origin: string): PlugNmeetBrand {
  const c = KANVISE_ROOM_COLOURS
  const logo = httpsAsset(origin, ROOM_LOGO_PATH)
  const css = httpsAsset(origin, ROOM_CSS_PATH)
  return {
    primary_color: c.indigo,
    primary_btn_bg_color: c.indigo,
    primary_btn_text_color: '#ffffff',
    secondary_color: c.lightMuted,
    secondary_btn_bg_color: c.lightRaised,
    secondary_btn_text_color: c.lightText,
    header_bg_color: c.lightSurface,
    footer_bg_color: c.lightSurface,
    footer_icon_bg_color: c.lightRaised,
    footer_icon_color: c.indigo,
    side_panel_bg_color: c.lightBg,
    background_color: c.lightBg,
    ...(logo ? { custom_logo: logo } : {}),
    ...(css ? { custom_css_url: css } : {}),
  }
}

export function buildPlugNmeetConfig(input: { serverUrl: string; origin: string; shareUrl: string }): Record<string, unknown> {
  const server = input.serverUrl.replace(/\/$/, '')
  return {
    serverUrl: input.serverUrl,
    staticAssetsPath: `${server}/assets`,
    enableAdaptiveStream: true,
    enableDynacast: true,
    enableSimulcast: true,
    videoCodec: 'vp8',
    defaultWebcamResolution: 'h720',
    defaultAudioPreset: 'speech',
    stopMicTrackOnMute: true,
    focusActiveSpeakerWebcam: true,
    maxNumDisplayWebcams: { desktop: 4, tablet: 2, mobile: 1 },
    meetingShareUrl: input.shareUrl,
    showPoorConnectionNotification: false,
    // The room is branded for PlugNMeet's dark theme (07 CR-03), so the toggle stays on
    // and the Kanvise style sheet carries the dark colours.
    disableDarkMode: false,
    designCustomization: buildDesignCustomization(input.origin),
  }
}
