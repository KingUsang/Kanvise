/**
 * PlugNMeet sends everyone who leaves a room to one address for the whole room,
 * the account page /class/:id?left=1. A student who came in on their own lesson
 * link has no account, so that page can't help them. This tab remembers the link
 * it came in on, and the leave page sends them back to it.
 */
const key = (lessonId: string) => `kanvise.left-link.${lessonId}`

/** A room is named `<lesson id>-g<n>` after recovery, or the lesson id itself. */
export function lessonIdOfRoom(roomId: string) {
  return roomId.replace(/-g\d+$/, '')
}

export function rememberLessonLink(roomId: string, token: string) {
  try { window.sessionStorage.setItem(key(lessonIdOfRoom(roomId)), token) } catch { /* private mode: they keep the leave page */ }
}

export function lessonLinkFor(lessonId: string): string | null {
  try { return window.sessionStorage.getItem(key(lessonId)) } catch { return null }
}
