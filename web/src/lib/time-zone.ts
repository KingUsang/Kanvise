/*
 * The time zone times are shown in: the one saved in the person's settings,
 * else the browser's. A saved "UTC" is an old default, not a choice.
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

export function viewerZone() {
  try {
    const saved = window.localStorage.getItem(KEY)
    if (saved) {
      new Intl.DateTimeFormat('en-US', { timeZone: saved })
      return saved
    }
  } catch {
    // No storage, or a zone this browser does not know.
  }
  return browserZone() || 'UTC'
}
