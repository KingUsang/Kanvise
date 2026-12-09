import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  classroomSymptoms,
  gettingStartedPaths,
  helpArticles,
  helpCollections,
  helpGroups,
  helpGuides,
  sanitizeHelpQuery,
  searchArticles,
  searchGuides,
  SUPPORT_EMAIL,
  type HelpArticle,
} from './help'

const REPO_ROOT = path.resolve(process.cwd(), '..')

/**
 * Vocabulary rule from docs/design/help-centre-brief.md (Section 9) and
 * docs/engineering/standards/01-product-domain-and-terminology.md.
 * Visible article prose must never contain these retired/banned words.
 */
const BANNED_PROSE_TERMS: Array<{ term: string; pattern: RegExp }> = [
  { term: 'learner', pattern: /\blearners?\b/i },
  { term: 'live class', pattern: /\blive class(es)?\b/i },
  { term: 'session', pattern: /\bsessions?\b/i },
  { term: 'assignment', pattern: /\bassignments?\b/i },
  { term: 'observer', pattern: /\bobservers?\b/i },
  { term: 'parent', pattern: /\bparents?\b/i },
  { term: 'guardian', pattern: /\bguardians?\b/i },
  { term: 'diagnostic', pattern: /\bdiagnostics?\b/i },
  { term: 'waiting room', pattern: /\bwaiting room\b/i },
]

function visibleProse(article: HelpArticle): string {
  const chunks: string[] = [article.title, article.summary, article.whyThisMatters, ...(article.prerequisites ?? [])]
  for (const section of article.sections) {
    chunks.push(section.heading)
    if (section.uiPath) chunks.push(section.uiPath)
    if (section.text) chunks.push(section.text)
    if (section.tip) chunks.push(section.tip)
    if (section.callout) {
      if (section.callout.title) chunks.push(section.callout.title)
      chunks.push(section.callout.body)
    }
    if (section.steps) {
      for (const step of section.steps) {
        chunks.push(step.text)
        if (step.detail) chunks.push(step.detail)
      }
    }
    if (section.comparison) {
      chunks.push(section.comparison.caption, ...section.comparison.columns)
      for (const row of section.comparison.rows) chunks.push(...row)
    }
    if (section.matrix) {
      chunks.push(section.matrix.caption, ...section.matrix.columns)
      for (const row of section.matrix.rows) {
        chunks.push(row.capability)
        if (row.detail) chunks.push(row.detail)
        for (const cell of row.values) chunks.push(cell.label)
      }
    }
    if (section.visual) {
      chunks.push(section.visual.title, section.visual.caption, section.visual.alt)
      for (const c of section.visual.callouts ?? []) chunks.push(c.label, c.detail)
    }
    if (section.faqs) {
      for (const faq of section.faqs) chunks.push(faq.q, faq.a)
    }
  }
  return chunks.join('\n')
}

describe('help guides structure & metadata', () => {
  it('uses support@kanvise.com as the official support address', () => {
    expect(SUPPORT_EMAIL).toBe('support@kanvise.com')
  })

  it('has unique slugs, valid collections, valid related links, owner and ISO lastVerified dates', () => {
    const slugs = helpGuides.map((guide) => guide.slug)
    const collectionIds = helpCollections.map((c) => c.id)
    expect(new Set(slugs).size).toBe(slugs.length)

    for (const guide of helpGuides) {
      expect(guide.related.filter((slug) => !slugs.includes(slug))).toEqual([])
      expect(helpGroups.map((group) => group.id)).toContain(guide.audience)
      expect(collectionIds).toContain(guide.collection)
      expect(guide.owner.trim().length).toBeGreaterThan(0)
      expect(guide.lastVerified).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(guide.sections.length).toBeGreaterThan(0)
      const sectionIds = guide.sections.map((s) => s.id)
      expect(new Set(sectionIds).size).toBe(sectionIds.length)
    }

    for (const startPath of gettingStartedPaths) {
      for (const step of startPath.steps) {
        expect(slugs).toContain(step.guideSlug)
      }
    }
  })
})

describe('vocabulary & UI-drift guards', () => {
  it('contains zero forbidden/legacy words in visible Help Centre prose', () => {
    for (const article of helpArticles) {
      const prose = visibleProse(article)
      for (const rule of BANNED_PROSE_TERMS) {
        expect(prose, `Article "${article.slug}" must not use banned term "${rule.term}"`).not.toMatch(rule.pattern)
      }
    }

    for (const symptom of classroomSymptoms) {
      const prose = [
        symptom.label,
        symptom.shortHint,
        symptom.fastestFix,
        ...symptom.steps.flatMap((s) => [s.title, s.detail]),
        ...(symptom.browserNotes ?? []).flatMap((n) => [n.browser, n.steps]),
      ].join('\n')
      for (const rule of BANNED_PROSE_TERMS) {
        expect(prose, `Symptom "${symptom.id}" must not use banned term "${rule.term}"`).not.toMatch(rule.pattern)
      }
    }
  })

  it('verifies every uiRef file exists and still contains its referenced UI label', () => {
    for (const article of helpArticles) {
      expect(article.uiRefs.length, `Article "${article.slug}" must declare at least one uiRef`).toBeGreaterThan(0)
      for (const ref of article.uiRefs) {
        const fullPath = path.join(REPO_ROOT, ref.file)
        expect(fs.existsSync(fullPath), `Missing uiRef file "${ref.file}" in article "${article.slug}"`).toBe(true)
        const source = fs.readFileSync(fullPath, 'utf8')
        expect(source, `UI label "${ref.label}" drifted in "${ref.file}" (referenced by "${article.slug}")`).toContain(ref.label)
      }
    }
  })

  it('verifies every launch article includes at least one real product screenshot that exists on disk', () => {
    for (const article of helpArticles) {
      const visuals = article.sections.flatMap((section) => (section.visual ? [section.visual] : []))
      expect(visuals.length, `Article "${article.slug}" must include at least one real screenshot`).toBeGreaterThan(0)
      for (const visual of visuals) {
        expect(visual.src.startsWith('/help/screenshots/'), `Screenshot "${visual.src}" in "${article.slug}" must live under /help/screenshots/`).toBe(true)
        const diskPath = path.join(REPO_ROOT, 'web', 'public', visual.src.replace(/^\//, ''))
        expect(fs.existsSync(diskPath), `Missing screenshot file "${diskPath}" referenced by "${article.slug}"`).toBe(true)
        expect(fs.statSync(diskPath).size, `Empty screenshot file "${diskPath}"`).toBeGreaterThan(0)
        expect(visual.alt.trim().length, `Missing alt text for "${visual.src}"`).toBeGreaterThan(20)
      }
    }
  })
})

describe('help search (synonyms, typos & sanitization)', () => {
  it('searches titles, steps, synonyms and everyday phrasing', () => {
    expect(searchGuides('camera').map((guide) => guide.slug)).toContain('test-your-classroom')
    expect(searchGuides('bank account').map((guide) => guide.slug)).toContain('get-paid')
    expect(searchGuides('calendly').map((guide) => guide.slug)).toContain('booking-links-and-calendly')
    expect(searchGuides('paid booking').map((guide) => guide.slug)).toContain('booking-links-and-calendly')
    expect(searchGuides('mic').map((guide) => guide.slug)).toContain('test-your-classroom')
    expect(searchGuides('csv').map((guide) => guide.slug)).toContain('add-students')
    expect(searchGuides('assignment').map((guide) => guide.slug)).toContain('student-homework')
    expect(searchGuides('join here instead').map((guide) => guide.slug)).toContain('classroom-links-and-entry')
    expect(searchGuides('permissions').map((guide) => guide.slug)).toContain('who-can-see-what')
    expect(searchGuides('zebra')).toEqual([])
    expect(searchGuides('  ')).toHaveLength(helpGuides.length)
  })

  it('handles 1-character typos on words >= 4 characters', () => {
    expect(searchArticles(helpArticles, 'micrphone').map((h) => h.article.slug)).toContain('test-your-classroom')
    expect(searchArticles(helpArticles, 'microfone').map((h) => h.article.slug)).toContain('test-your-classroom')
    expect(searchArticles(helpArticles, 'paymnt').map((h) => h.article.slug)).toContain('get-paid')
  })

  it('sanitizes emails and long digit strings out of analytics queries', () => {
    expect(sanitizeHelpQuery('  My email is ada@example.com 0123456789  ')).toBe('my email is [email] [number]')
  })
})
