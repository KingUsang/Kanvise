import { describe, expect, it, vi } from 'vitest'

const redirect = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ redirect }))

import StudentSettingsPage from './page'

describe('old student Settings page', () => {
  it('sends old links to Me', () => {
    StudentSettingsPage()
    expect(redirect).toHaveBeenCalledWith('/dashboard/student/me')
  })
})
