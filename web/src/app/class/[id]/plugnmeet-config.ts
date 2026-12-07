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

export const ROOM_LOGO_PATH = '/brand/kanvise-app-icon.svg'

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
}

/** PlugNMeet only accepts HTTPS addresses for its logo, so a plain http page (local development) leaves them out. */
function httpsAsset(origin: string, path: string): string | undefined {
  const base = origin.replace(/\/$/, '')
  return /^https:\/\//.test(base) ? `${base}${path}` : undefined
}

/** The room is light only (07), so these colours are the whole theme. */
export function buildDesignCustomization(origin: string): PlugNmeetBrand {
  const c = KANVISE_ROOM_COLOURS
  const logo = httpsAsset(origin, ROOM_LOGO_PATH)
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
    // Light only: this ignores the device setting and removes PlugNMeet's sun/moon switch.
    disableDarkMode: true,
    designCustomization: buildDesignCustomization(input.origin),
  }
}
