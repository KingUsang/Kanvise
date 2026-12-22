/*
 * Screens show times in the browser's zone. The zone saved in a person's
 * settings is what their emails use. A saved "UTC" is an old default, not a choice.
 */

const KEY = 'kanvise.timezone'

export function browserZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch {
    return ''
  }
}

export const isChosenZone = (zone: string | null | undefined): zone is string => Boolean(zone) && zone !== 'UTC' && zone !== 'Etc/UTC'

/** Keeps the saved zone where plain formatting functions can read it. */
export function rememberZone(zone: string | null | undefined) {
  try {
    if (isChosenZone(zone)) window.localStorage.setItem(KEY, zone)
    else window.localStorage.removeItem(KEY)
  } catch {
    // Storage is unavailable: the browser's zone is used.
  }
}

/**
 * Screens show every time in the browser's own zone, with no zone label
 * (redesign, Phase 3). The saved zone is only for emails.
 */
export function viewerZone() {
  return browserZone() || 'UTC'
}
