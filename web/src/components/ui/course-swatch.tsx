/**
 * Named course colours; values live in globals.css (--dashboard-course-*).
 * 11 swatches (04 CW-1), none orange because orange means "you are here"
 * (00 section 11). The API holds the same names in api/src/lib/course-palette.ts.
 */
export const courseColors = ['indigo', 'teal', 'purple', 'pink', 'amber', 'green', 'blue', 'slate', 'rose', 'cyan', 'lime'] as const
export type CourseColor = (typeof courseColors)[number]

const colorClasses: Record<CourseColor, string> = {
  indigo: 'bg-dashboard-course-indigo',
  teal: 'bg-dashboard-course-teal',
  purple: 'bg-dashboard-course-purple',
  pink: 'bg-dashboard-course-pink',
  amber: 'bg-dashboard-course-amber',
  green: 'bg-dashboard-course-green',
  blue: 'bg-dashboard-course-blue',
  slate: 'bg-dashboard-course-slate',
  rose: 'bg-dashboard-course-rose',
  cyan: 'bg-dashboard-course-cyan',
  lime: 'bg-dashboard-course-lime',
}

const sizeClasses = { sm: 'size-2 rounded-[2px] opacity-80', md: 'size-2.5 rounded-[3px] opacity-80', lg: 'size-8 rounded-dashboard-control' } as const

// The large size is a calm pale tile with a small solid mark, never a saturated block.
const LARGE_MARK = 'size-2.5 rounded-[3px] opacity-80'

// The first eight only, so a fallback colour for a record with no stored colour never changes.
const fallbackColors = courseColors.slice(0, 8)

/** Pick a stable colour for a course that has none stored yet. */
export function courseColorFor(seed: string): CourseColor {
  let hash = 0
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return fallbackColors[hash % fallbackColors.length]
}

export function isCourseColor(value: unknown): value is CourseColor {
  return typeof value === 'string' && (courseColors as readonly string[]).includes(value)
}

/** The course's stored colour, or a stable one from its id when none is stored (older rows, links without a colour). */
export function courseColorOf(course: { id: string; colour?: string | null }): CourseColor {
  return isCourseColor(course.colour) ? course.colour : courseColorFor(course.id)
}

/**
 * A course's own colour as a small rounded square, never a round dot, so it
 * cannot be mistaken for a status dot (SH-15). Decorative: the course name
 * always appears next to it.
 */
export function CourseSwatch({ color, size = 'md', className = '' }: { color: CourseColor; size?: keyof typeof sizeClasses; className?: string }) {
  if (size === 'lg') {
    return <span aria-hidden="true" data-course-color={color} style={{ backgroundColor: `color-mix(in srgb, var(--dashboard-course-${color}) 12%, white)` }} className={`inline-flex shrink-0 items-center justify-center ${sizeClasses.lg} ${className}`.trim()}>
      <span className={`${LARGE_MARK} ${colorClasses[color]}`} />
    </span>
  }
  return <span aria-hidden="true" data-course-color={color} className={`inline-block shrink-0 ${sizeClasses[size]} ${colorClasses[color]} ${className}`.trim()} />
}
