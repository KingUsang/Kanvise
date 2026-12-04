import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildDesignCustomization, buildPlugNmeetConfig, ROOM_CSS_PATH } from './plugnmeet-config'

const ORANGE = /#(994704|c2410c|ea580c|f97316|fb923c|b45309|d97706)/i

describe('PlugNMeet configuration', () => {
  it('uses https addresses for the logo and the style sheet', () => {
    const brand = buildDesignCustomization('https://app.kanvise.com')
    expect(brand.custom_logo).toBe('https://app.kanvise.com/kanvise_logo_small_blue.png')
    expect(brand.custom_css_url).toBe('https://app.kanvise.com/plugnmeet-kanvise-dark.css')
    for (const url of [brand.custom_logo, brand.custom_css_url]) expect(url).toMatch(/^https:\/\//)
  })

  it('leaves the logo and style sheet out on a plain http page, because PlugNMeet rejects them', () => {
    const brand = buildDesignCustomization('http://localhost:3000')
    expect(brand).not.toHaveProperty('custom_logo')
    expect(brand).not.toHaveProperty('custom_css_url')
  })

  it('uses indigo for buttons and never orange', () => {
    const brand = buildDesignCustomization('https://app.kanvise.com')
    expect(brand.primary_color).toBe('#312783')
    expect(brand.primary_btn_bg_color).toBe('#312783')
    expect(JSON.stringify(brand)).not.toMatch(ORANGE)
  })

  it('keeps the dark theme available and points the room at the shared link', () => {
    const config = buildPlugNmeetConfig({ serverUrl: 'https://meet.example.com/', origin: 'https://app.kanvise.com', shareUrl: 'https://app.kanvise.com/live/abc' })
    expect(config.disableDarkMode).toBe(false)
    expect(config.staticAssetsPath).toBe('https://meet.example.com/assets')
    expect(config.meetingShareUrl).toBe('https://app.kanvise.com/live/abc')
    expect(config.designCustomization).toEqual(buildDesignCustomization('https://app.kanvise.com'))
  })

  it('serves a public style sheet that only sets colours, with no orange and no layout rules', () => {
    const css = readFileSync(join(__dirname, '../../../../public', ROOM_CSS_PATH), 'utf8')
    expect(css).not.toMatch(ORANGE)
    expect(css).not.toMatch(/\b(display|position|width|height|margin|padding|top|left|right|bottom|visibility)\s*:/i)
    // PlugNMeet puts its dark class on <body>; an html.dark selector never matches in the room.
    expect(css).toMatch(/body\.dark/)
    expect(css).not.toMatch(/html\.dark/)
    expect(css).not.toMatch(/url\(\s*['"]?http:/i)
  })
})
