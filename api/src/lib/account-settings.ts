import { z } from 'zod'
import { supabase } from './supabase'
import { DEFAULT_CLASSROOM_OPENS_MINUTES } from './dashboard-overview'
import { defaultLessonMinutes, AUDIENCES, CLASS_FORMATS, MAX_SUBJECTS, type Audience } from './onboarding'

/** 12 CFG-L, CFG-A: account settings, stored as columns on schools (20 DM-14). */
export const LESSON_MINUTES = [30, 45, 60, 90] as const
export const CLASSROOM_OPENS_CHOICES = [5, 10, 15, 30] as const
export const AUTO_END_CHOICES = [5, 10, 15, 30] as const
export const KEEP_RECORDINGS_CHOICES = [30, 90, 365] as const

function oneOf<T extends readonly number[]>(choices: T) {
  return z.number().int().refine((value): value is T[number] => choices.includes(value))
}

export const accountSettingsSchema = z.object({
  default_lesson_minutes: oneOf(LESSON_MINUTES),
  classroom_opens_minutes: oneOf(CLASSROOM_OPENS_CHOICES),
  remind_students_24h: z.boolean(),
  end_lessons_automatically: z.boolean(),
  auto_end_minutes: oneOf(AUTO_END_CHOICES),
  record_lessons: z.boolean(),
  students_can_watch_recordings: z.boolean(),
  keep_recordings_days: oneOf(KEEP_RECORDINGS_CHOICES),
  // CFG-A: the same four fields for every account type (D-18, D-19).
  name: z.string().trim().min(2).max(80),
  logo_url: z.string().trim().url().max(500).nullable(),
  country: z.string().trim().toUpperCase().length(2).nullable(),
  currency: z.string().trim().toUpperCase().length(3).nullable(),
  timezone: z.string().trim().min(1).max(64).refine(isTimezone).nullable(),
}).partial().strict()

export const teachingSchema = z.object({
  audience: z.enum(AUDIENCES),
  class_format: z.enum(CLASS_FORMATS),
  subjects: z.array(z.string().trim().min(1).max(40)).max(MAX_SUBJECTS),
}).partial().strict()

export function isTimezone(value: string) {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value })
    return true
  } catch {
    return false
  }
}

export type SchoolSettingsRow = {
  default_lesson_minutes: number | null
  classroom_opens_minutes: number | null
  remind_students_24h: boolean | null
  end_lessons_automatically: boolean | null
  auto_end_minutes: number | null
  record_lessons: boolean | null
  students_can_watch_recordings: boolean | null
  keep_recordings_days: number | null
  name: string | null
  logo_url: string | null
  country: string | null
  currency: string | null
  timezone: string | null
}

export const SCHOOL_SETTINGS_COLUMNS = 'default_lesson_minutes, classroom_opens_minutes, remind_students_24h, end_lessons_automatically, auto_end_minutes, record_lessons, students_can_watch_recordings, keep_recordings_days, name, logo_url, country, currency, timezone'

/** Stored values with the spec defaults filled in. The lesson length follows who the tutor teaches until it is chosen. */
export function resolveAccountSettings(row: Partial<SchoolSettingsRow> | null, audience: Audience | null) {
  return {
    default_lesson_minutes: row?.default_lesson_minutes ?? defaultLessonMinutes(audience ?? 'both'),
    classroom_opens_minutes: row?.classroom_opens_minutes ?? DEFAULT_CLASSROOM_OPENS_MINUTES,
    remind_students_24h: row?.remind_students_24h ?? false,
    end_lessons_automatically: row?.end_lessons_automatically ?? true,
    auto_end_minutes: row?.auto_end_minutes ?? 10,
    record_lessons: row?.record_lessons ?? true,
    students_can_watch_recordings: row?.students_can_watch_recordings ?? true,
    keep_recordings_days: row?.keep_recordings_days ?? 90,
    name: row?.name ?? '',
    logo_url: row?.logo_url ?? null,
    country: row?.country ?? null,
    currency: row?.currency ?? null,
    timezone: row?.timezone ?? null,
  }
}

/** The minutes before a lesson that the classroom opens for students (CFG-L). Falls back to 15 when unset or unreadable. */
export async function loadClassroomOpensMinutes(accountId: string): Promise<number> {
  const { data, error } = await (supabase as any)
    .from('schools')
    .select('classroom_opens_minutes')
    .eq('id', accountId)
    .maybeSingle()
  if (error) console.error('account_settings.classroom_opens_failed', { code: error.code })
  const minutes = Number(data?.classroom_opens_minutes)
  return (CLASSROOM_OPENS_CHOICES as readonly number[]).includes(minutes) ? minutes : DEFAULT_CLASSROOM_OPENS_MINUTES
}
