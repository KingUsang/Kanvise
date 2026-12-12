import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ calls: [] as Array<{ op: string; args: unknown[] }>, error: null as any }))
vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      const builder: any = {
        update: (payload: unknown) => { mocks.calls.push({ op: `${table}.update`, args: [payload] }); return builder },
        eq: (...args: unknown[]) => { mocks.calls.push({ op: 'eq', args }); return builder },
        or: (...args: unknown[]) => { mocks.calls.push({ op: 'or', args }); return builder },
        then: (resolve: any) => resolve({ error: mocks.error }),
      }
      return builder
    },
  },
}))

import { browserTimezoneField, saveBrowserTimezone } from './person-timezone'

describe('saveBrowserTimezone', () => {
  beforeEach(() => { mocks.calls = []; mocks.error = null })

  it('saves the zone for a person with no sign-in, or one with no zone yet', async () => {
    expect(await saveBrowserTimezone('person-1', 'Europe/London')).toBe(true)
    expect(mocks.calls).toEqual([
      { op: 'user_profiles.update', args: [{ timezone: 'Europe/London' }] },
      { op: 'eq', args: ['id', 'person-1'] },
      { op: 'or', args: ['timezone.is.null,and(supabase_auth_id.is.null,timezone.neq."Europe/London")'] },
    ])
  })

  it('ignores a missing person or a zone the runtime does not know', async () => {
    expect(await saveBrowserTimezone(null, 'Europe/London')).toBe(false)
    expect(await saveBrowserTimezone('person-1', 'Mars/Olympus')).toBe(false)
    expect(await saveBrowserTimezone('person-1', undefined)).toBe(false)
    expect(mocks.calls).toEqual([])
  })

  it('never throws when the write fails', async () => {
    mocks.error = { message: 'down' }
    await expect(saveBrowserTimezone('person-1', 'Africa/Lagos')).resolves.toBe(false)
  })

  it('drops an unknown zone from a request instead of refusing it', () => {
    expect(browserTimezoneField.parse('America/Toronto')).toBe('America/Toronto')
    expect(browserTimezoneField.parse('not a zone')).toBeUndefined()
    expect(browserTimezoneField.parse(undefined)).toBeUndefined()
  })
})
