import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ timezone: null as string | null }))
vi.mock('../lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { timezone: mocks.timezone }, error: null }) }) }) }) },
}))

import { formatEmailDate, formatEmailDateTime, formatEmailDay, formatEmailTime, readerTimeZone, resolveAccountTimeZone, zoneName } from './format-email-time'

const fourPmLagos = '2026-12-01T15:00:00Z' // Tue 1 Dec, 4:00 PM in Lagos

describe('formatEmailTime (NTF-04, NTF-09)', () => {
  it('names the account zone', () => {
    expect(formatEmailTime(fourPmLagos, 'Africa/Lagos')).toBe('4:00 PM WAT')
  })

  it("writes the reader's own zone and names it once", () => {
    expect(formatEmailTime(fourPmLagos, 'Africa/Accra')).toBe('3:00 PM GMT')
    expect(formatEmailDateTime('2026-12-01T22:00:00Z', 'America/New_York')).toBe('Tue 1 Dec, 5:00 PM EST')
    expect(formatEmailDateTime(fourPmLagos, 'Africa/Lagos')).not.toContain('your time')
  })

  it("uses the person's zone, else the account's", () => {
    expect(readerTimeZone('Africa/Accra', 'Africa/Lagos')).toBe('Africa/Accra')
    expect(readerTimeZone(null, 'Europe/London')).toBe('Europe/London')
    expect(readerTimeZone('Not/AZone', 'Africa/Lagos')).toBe('Africa/Lagos')
    expect(readerTimeZone(null, 'Not/AZone')).toBe('Africa/Lagos')
  })

  it('uses the names people use for African zones', () => {
    const at = new Date(fourPmLagos)
    expect(zoneName(at, 'Africa/Johannesburg')).toBe('SAST')
    expect(zoneName(at, 'Africa/Nairobi')).toBe('EAT')
    expect(zoneName(at, 'Africa/Accra')).toBe('GMT')
    expect(zoneName(at, 'Europe/London')).toBe('GMT')
    expect(zoneName(new Date('2026-07-01T12:00:00Z'), 'Europe/London')).toBe('BST')
    expect(zoneName(at, 'America/New_York')).toBe('EST')
  })

  it('falls back to the launch timezone for an unknown zone', () => {
    expect(formatEmailTime(fourPmLagos, 'Not/AZone')).toBe('4:00 PM WAT')
  })

  it('writes the date and time together', () => {
    expect(formatEmailDate(fourPmLagos, 'Africa/Lagos')).toBe('Tue 1 Dec')
    expect(formatEmailDateTime(fourPmLagos, 'Africa/Lagos')).toBe('Tue 1 Dec, 4:00 PM WAT')
  })

  it('works out today and tomorrow in the same zone as the time', () => {
    const now = new Date('2026-12-01T22:30:00Z') // 11:30 PM Tue in Lagos, 7:30 AM Wed in Tokyo
    expect(formatEmailDay('2026-12-01T22:45:00Z', 'Africa/Lagos', now)).toBe('today')
    expect(formatEmailDay('2026-12-02T09:00:00Z', 'Africa/Lagos', now)).toBe('tomorrow')
    expect(formatEmailDay('2026-12-02T09:00:00Z', 'Asia/Tokyo', now)).toBe('today')
    expect(formatEmailDay('2026-12-05T09:00:00Z', 'Africa/Lagos', now)).toBe('Sat 5 Dec')
  })

  it("reads the account's zone, and falls back to Africa/Lagos", async () => {
    mocks.timezone = 'Europe/London'
    await expect(resolveAccountTimeZone('school-1')).resolves.toBe('Europe/London')
    mocks.timezone = null
    await expect(resolveAccountTimeZone('school-1')).resolves.toBe('Africa/Lagos')
    mocks.timezone = 'Not/AZone'
    await expect(resolveAccountTimeZone('school-1')).resolves.toBe('Africa/Lagos')
  })
})
