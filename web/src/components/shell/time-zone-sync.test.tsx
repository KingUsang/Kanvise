import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ fetchMyProfile: vi.fn(), saveMyProfile: vi.fn(async () => ({})) }))
vi.mock('@/lib/settings-api', () => m)

import { browserZone, viewerZone } from '@/lib/time-zone'
import { TimeZoneSync } from './time-zone-sync'

beforeEach(() => { vi.clearAllMocks(); window.localStorage.clear() })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const browser = (zone: string) => vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: zone } as Intl.ResolvedDateTimeFormatOptions)

describe('TimeZoneSync', () => {
  it('shows times in the saved zone and does not change it', async () => {
    browser('Africa/Lagos')
    m.fetchMyProfile.mockResolvedValue({ timezone: 'Europe/London' })
    render(<TimeZoneSync />)
    await waitFor(() => expect(viewerZone()).toBe('Europe/London'))
    expect(m.saveMyProfile).not.toHaveBeenCalled()
  })
  it.each([null, 'UTC'])('saves the browser zone when the saved one is %s', async (timezone) => {
    browser('Africa/Lagos')
    m.fetchMyProfile.mockResolvedValue({ timezone })
    render(<TimeZoneSync />)
    await waitFor(() => expect(m.saveMyProfile).toHaveBeenCalledWith({ timezone: 'Africa/Lagos' }))
    expect(viewerZone()).toBe(browserZone())
  })
})
