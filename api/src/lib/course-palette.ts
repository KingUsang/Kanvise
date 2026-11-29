/*
 * The colours a course can have (04 CW-1: 11 swatches, none orange, because
 * orange means "you are here", 00 section 11). The database stores only the
 * name, so adding a colour needs no migration. The web palette
 * (web/src/components/ui/course-swatch.tsx) must hold the same names.
 *
 * rose, cyan and lime were added for the 11: on white each is at least 4.99:1
 * (rose #be123c 6.29, cyan #0e7490 5.36, lime #4d7c0f 4.99), above the 3:1 a
 * graphic needs and the 4.5:1 of the existing eight.
 */
export const COURSE_COLOURS = [
  'indigo',
  'teal',
  'purple',
  'pink',
  'amber',
  'green',
  'blue',
  'slate',
  'rose',
  'cyan',
  'lime',
] as const

export type CourseColour = (typeof COURSE_COLOURS)[number]

/** The colour fewest of the account's courses use; the first in the palette order on a tie. */
export function leastUsedColour(inUse: Array<string | null>): CourseColour {
  const counts = new Map<string, number>(COURSE_COLOURS.map((colour) => [colour, 0]))
  for (const colour of inUse) if (colour && counts.has(colour)) counts.set(colour, (counts.get(colour) || 0) + 1)
  return [...COURSE_COLOURS].sort((a, b) => (counts.get(a) || 0) - (counts.get(b) || 0))[0]
}
