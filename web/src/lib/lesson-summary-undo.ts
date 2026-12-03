/*
 * "Lesson complete." with Undo (08 SM-04) belongs on the lesson page the tutor lands on. Leaving the page that
 * pressed Complete closes any Undo window (the toaster does that on every route change), so the editor leaves
 * the toast for the lesson page to show once it has loaded.
 */
type Pending = { lessonId: string; proposals: number }

let pending: Pending | null = null

export function rememberCompletion(next: Pending) {
  pending = next
}

export function takeCompletion(lessonId: string): Pending | null {
  if (!pending || pending.lessonId !== lessonId) return null
  const found = pending
  pending = null
  return found
}

export function resetCompletionForTests() {
  pending = null
}
