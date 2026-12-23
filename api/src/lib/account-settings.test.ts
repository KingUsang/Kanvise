import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ result: { data: null as unknown, error: null as unknown } }))
vi.mock('./supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => mocks.result }) }) }) },
}))

import { accountSettingsSchema, loadClassroomOpensMinutes, resolveAccountSettings, teachingSchema } from './account-settings'
import { lessonDisplayStatus } from './dashboard-overview'
import { lessonChipStatus } from './global-search'

describe('classroom opens (CFG-L, 10-build-status)', () => {
  beforeEach(() => { mocks.result = { data: null, error: null } })

  it('is 15 minutes when the account has not chosen', async () => {
    expect(await loadClassroomOpensMinutes('a')).toBe(15)
    mocks.result = { data: { classroom_opens_minutes: null }, error: null }
    expect(await loadClassroomOpensMinutes('a')).toBe(15)
  })

  it('is 15 minutes when the setting cannot be read or holds an odd value', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mocks.result = { data: null, error: { code: '500' } }
    expect(await loadClassroomOpensMinutes('a')).toBe(15)
    mocks.result = { data: { classroom_opens_minutes: 7 }, error: null }
    expect(await loadClassroomOpensMinutes('a')).toBe(15)
  })

  it('reads the account setting', async () => {
    for (const minutes of [5, 10, 30]) {
      mocks.result = { data: { classroom_opens_minutes: minutes }, error: null }
      expect(await loadClassroomOpensMinutes('a')).toBe(minutes)
    }
  })

  it('moves the Starting soon status with the setting', () => {
    const now = new Date('2026-11-28T10:00:00Z')
    const lesson = { status: 'scheduled', scheduled_at: '2026-11-28T10:20:00Z', duration_minutes: 60 }
    expect(lessonDisplayStatus(lesson, now)).toBe('planned')
    expect(lessonDisplayStatus(lesson, now, 30)).toBe('starting-soon')
    expect(lessonChipStatus(lesson, now)).toBe('planned')
    expect(lessonChipStatus(lesson, now, 30)).toBe('starting-soon')
    expect(lessonChipStatus({ ...lesson, scheduled_at: '2026-11-28T10:10:00Z' }, now, 5)).toBe('planned')
    // A started lesson whose room is opening or waiting to reopen reads Live, as on the lesson page.
    expect(lessonChipStatus({ ...lesson, status: 'ready' }, now)).toBe('live')
    expect(lessonChipStatus({ ...lesson, scheduled_at: '2026-11-28T09:50:00Z', lesson_started_at: '2026-11-28T09:51:00Z' }, now)).toBe('live')
  })
})

describe('account settings', () => {
  it('fills in the spec defaults', () => {
    expect(resolveAccountSettings(null, null)).toMatchObject({
      default_lesson_minutes: 60, classroom_opens_minutes: 15, remind_students_24h: false,
      end_lessons_automatically: true, auto_end_minutes: 10, record_lessons: true,
      students_can_watch_recordings: true, keep_recordings_days: 90,
    })
    expect(resolveAccountSettings(null, 'children_teens').default_lesson_minutes).toBe(45)
    expect(resolveAccountSettings({ default_lesson_minutes: 90 }, 'children_teens').default_lesson_minutes).toBe(90)
  })

  it('accepts only the listed choices and the four General fields', () => {
    expect(accountSettingsSchema.safeParse({ classroom_opens_minutes: 30, keep_recordings_days: 365 }).success).toBe(true)
    expect(accountSettingsSchema.safeParse({ classroom_opens_minutes: 12 }).success).toBe(false)
    expect(accountSettingsSchema.safeParse({ keep_recordings_days: 60 }).success).toBe(false)
    expect(accountSettingsSchema.safeParse({ auto_end_minutes: 20 }).success).toBe(false)
    expect(accountSettingsSchema.safeParse({ name: 'Alex Thompson Tutoring', logo_url: null, country: 'ng', currency: 'ngn', timezone: 'Africa/Lagos' }).success).toBe(true)
    expect(accountSettingsSchema.safeParse({ timezone: 'Mars/Base' }).success).toBe(false)
    expect(accountSettingsSchema.safeParse({ slug: 'x' }).success).toBe(false)
    expect(accountSettingsSchema.safeParse({ account_type: 'centre' }).success).toBe(false)
  })

  it('never lets How you teach change the account type', () => {
    expect(teachingSchema.safeParse({ audience: 'adults', teaching_mode: 'team' }).success).toBe(false)
    expect(teachingSchema.safeParse({ audience: 'adults', class_format: 'both', subjects: ['Maths'] }).success).toBe(true)
  })
})
