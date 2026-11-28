import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: {} }))

import { searchSettings } from './global-search'

describe('settings in global search (SH-05, 12 Search and Jump to)', () => {
  it('finds a setting with its section and card, as the settings search shows it', () => {
    const [first] = searchSettings({ role: 'admin' }, 'record')
    expect(first).toMatchObject({ type: 'setting', name: 'Record lessons', detail: 'Lessons and classroom › Recordings', href: '/dashboard/settings?section=lessons&row=record-lessons' })
  })

  it('finds a section by its name', () => {
    expect(searchSettings({ role: 'admin' }, 'general').map((result) => result.name)).toContain('Logo')
  })

  it('shows agency tutors only the PERSONAL rows', () => {
    expect(searchSettings({ role: 'tutor' }, 'record')).toEqual([])
    expect(searchSettings({ role: 'tutor' }, 'password').map((result) => result.name)).toEqual(['Password'])
    expect(searchSettings({ role: 'tutor' }, 'delete')).toEqual([])
  })

  it('has nothing for sections that do not exist yet', () => {
    for (const term of ['notification', 'kavi', 'billing', 'writing style']) {
      expect(searchSettings({ role: 'admin' }, term)).toEqual([])
    }
  })

  it('never links to a hidden section', () => {
    const hrefs = searchSettings({ role: 'admin' }, 'a').map((result) => result.href)
    for (const href of hrefs) expect(href).toMatch(/section=(profile|security|teach|lessons|general|data)&/)
  })
})
