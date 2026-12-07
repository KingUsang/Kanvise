import { describe, expect, it } from 'vitest'
import { findSettingRows, groupedSettingsSections, rowPlace, SETTINGS_ROWS, visibleSettingsSections } from './settings-catalogue'

describe('Settings groups and sections (D-17 to D-19)', () => {
  it('lists PERSONAL, LESSONS and ACCOUNT with the spec section names for an admin or independent tutor', () => {
    expect(groupedSettingsSections(true).map((group) => [group.label, group.sections.map((section) => section.label)])).toEqual([
      ['PERSONAL', ['My profile', 'Sign-in and security', 'Notifications']],
      ['LESSONS', ['How you teach', 'Lessons and classroom', 'Availability', 'Kavi']],
      ['ACCOUNT', ['General', 'Data and privacy']],
    ])
  })

  it('hides Kavi when showKavi is false (Without Kavi)', () => {
    expect(groupedSettingsSections(true, false).map((group) => [group.label, group.sections.map((section) => section.label)])).toEqual([
      ['PERSONAL', ['My profile', 'Sign-in and security', 'Notifications']],
      ['LESSONS', ['How you teach', 'Lessons and classroom', 'Availability']],
      ['ACCOUNT', ['General', 'Data and privacy']],
    ])
    expect(findSettingRows('writing style', true, false)).toEqual([])
  })

  it('shows an agency tutor only the PERSONAL group', () => {
    expect(groupedSettingsSections(false).map((group) => group.label)).toEqual(['PERSONAL', 'LESSONS'])
    expect(visibleSettingsSections(false).map((section) => section.id)).toEqual(['profile', 'security', 'notifications', 'availability'])
  })

  it('has no Billing or team setting, and keeps the current Kavi/Notifications sections', () => {
    const everything = JSON.stringify([groupedSettingsSections(true), SETTINGS_ROWS])
    for (const word of ['Billing', 'Team', 'I teach too']) expect(everything).not.toContain(word)
    expect(groupedSettingsSections(true).flatMap((group) => group.sections.map((section) => section.label))).toEqual(expect.arrayContaining(['Notifications', 'Kavi']))
  })
})

describe('Find a setting', () => {
  it('shows the place of each match like Lessons and classroom › Recordings', () => {
    const matches = findSettingRows('record', true)
    expect(matches.length).toBeGreaterThanOrEqual(3)
    expect(rowPlace(matches.find((row) => row.id === 'record-lessons')!)).toBe('Lessons and classroom › Recordings')
  })

  it('finds nothing for a setting that does not exist', () => {
    expect(findSettingRows('zoom', true)).toEqual([])
    // Only the Country line mentions billing ("Used later for billing"); there is no Billing setting or section.
    expect(findSettingRows('billing', true).map((row) => row.id)).toEqual(['country'])
    expect(findSettingRows('', true)).toEqual([])
  })

  it('does not show an agency tutor the account settings', () => {
    expect(findSettingRows('record', false)).toEqual([])
    expect(findSettingRows('password', false).map((row) => row.id)).toEqual(['password'])
  })
})
