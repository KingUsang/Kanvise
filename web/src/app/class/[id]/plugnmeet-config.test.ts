import { describe, expect, it } from 'vitest'
import { buildDesignCustomization, buildPlugNmeetConfig } from './plugnmeet-config'

const ORANGE = /#(994704|c2410c|ea580c|f97316|fb923c|b45309|d97706)/i

describe('PlugNMeet configuration', () => {
  it('uses an https address for the logo', () => {
    const brand = buildDesignCustomization('https://app.kanvise.com')
    expect(brand.custom_logo).toBe('https://app.kanvise.com/brand/kanvise-app-icon.svg')
  })

  it('leaves the logo out on a plain http page, because PlugNMeet rejects it', () => {
    const brand = buildDesignCustomization('http://localhost:3000')
    expect(brand).not.toHaveProperty('custom_logo')
  })

  it('uses indigo for buttons and never orange', () => {
    const brand = buildDesignCustomization('https://app.kanvise.com')
    expect(brand.primary_color).toBe('#312783')
    expect(brand.primary_btn_bg_color).toBe('#312783')
    expect(JSON.stringify(brand)).not.toMatch(ORANGE)
  })

  it('keeps the room light only and points the room at the shared link', () => {
    const config = buildPlugNmeetConfig({ serverUrl: 'https://meet.example.com/', origin: 'https://app.kanvise.com', shareUrl: 'https://app.kanvise.com/live/abc' })
    expect(config.disableDarkMode).toBe(true)
    expect(config.staticAssetsPath).toBe('https://meet.example.com/assets')
    expect(config.meetingShareUrl).toBe('https://app.kanvise.com/live/abc')
    expect(config.designCustomization).toEqual(buildDesignCustomization('https://app.kanvise.com'))
  })
})
