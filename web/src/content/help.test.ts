import { describe, expect, it } from 'vitest'
import { helpGroups, helpGuides, searchGuides } from './help'

describe('help guides', () => {
  it('has one address per guide, and only links to guides that exist', () => {
    const slugs = helpGuides.map((guide) => guide.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
    for (const guide of helpGuides) {
      expect(guide.related.filter((slug) => !slugs.includes(slug))).toEqual([])
      expect(helpGroups.map((group) => group.id)).toContain(guide.audience)
    }
  })

  it('searches titles and steps', () => {
    expect(searchGuides('camera').map((guide) => guide.slug)).toContain('test-your-classroom')
    expect(searchGuides('bank account').map((guide) => guide.slug)).toContain('get-paid')
    expect(searchGuides('zebra')).toEqual([])
    expect(searchGuides('  ')).toHaveLength(helpGuides.length)
  })
})
