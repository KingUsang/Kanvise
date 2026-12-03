import { describe, expect, it } from 'vitest'
import { currencyForCountry, filterTimezones, timezoneLabel, timezoneOptions } from './settings-format'

const at = new Date('2026-11-28T15:02:00Z')

describe('timezone labels', () => {
  it('shows the city, zone and local time instead of the raw zone name', () => {
    const label = timezoneLabel('Africa/Lagos', at)
    expect(label).toMatch(/^Lagos \(.+\) · 4:02 PM$/)
    expect(label).not.toContain('Africa')
    expect(timezoneLabel('America/Los_Angeles', at)).toMatch(/^Los Angeles/)
  })

  it('finds a zone by city and keeps the chosen one in the list', () => {
    const options = timezoneOptions(at, ['Africa/Lagos', 'Europe/London', 'Asia/Tokyo'])
    expect(filterTimezones(options, 'lag').map((option) => option.value)).toEqual(['Africa/Lagos'])
    expect(filterTimezones(options, 'lon', 'Asia/Tokyo').map((option) => option.value)).toEqual(['Asia/Tokyo', 'Europe/London'])
    expect(filterTimezones(options, 'zzz')).toEqual([])
  })
})

describe('currency for a country', () => {
  it('suggests the usual currency', () => {
    expect(currencyForCountry('NG')).toBe('NGN')
    expect(currencyForCountry('XX')).toBeNull()
  })
})
