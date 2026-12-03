/** Words for Home before anything is scheduled (09 SA-03, Empty first day). */
export function studentGreeting(firstName: string) {
  return firstName.trim() ? `Hi ${firstName.trim()}` : 'Hi there'
}

export function formatHomeDate(date: Date, timeZone?: string | null) {
  const options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }
  try {
    return new Intl.DateTimeFormat('en-GB', timeZone ? { ...options, timeZone } : options).format(date)
  } catch {
    return new Intl.DateTimeFormat('en-GB', options).format(date)
  }
}

export const NO_LESSON_TITLE = 'No lesson booked yet.'
export const NOTHING_DUE = 'Nothing due right now.'
export const REMINDER_CARD_TITLE = 'Get a reminder before each lesson.'

export function noLessonLine(tutor: string) {
  return `${tutor} will add your next one.`
}

export function firstDayCard(tutor: string) {
  return `When ${tutor} books your first lesson, you'll see it here. You'll also find homework and what ${tutor} says after each lesson.`
}
