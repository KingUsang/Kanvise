import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  articlesByCollection,
  classroomSymptoms,
  helpArticles,
  helpCollections,
  helpGuides,
  sanitizeHelpQuery,
  searchArticles,
  searchGuides,
  SUPPORT_EMAIL,
  type HelpArticle,
  type HelpMedia,
} from './help'

const REPO_ROOT = path.resolve(process.cwd(), '..')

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

function allMedia(article: HelpArticle): HelpMedia[] {
  const items: HelpMedia[] = []
  for (const section of article.sections) {
    if (section.media) items.push(section.media)
    for (const step of section.steps ?? []) {
      if (step.media) items.push(step.media)
    }
  }
  return items
}

function visibleProse(article: HelpArticle): string {
  const chunks: string[] = [article.title, article.summary, article.intro, ...(article.prerequisites ?? [])]
  for (const section of article.sections) {
    chunks.push(section.heading)
    if (section.text) chunks.push(section.text)
    if (section.callout) {
      if (section.callout.title) chunks.push(section.callout.title)
      chunks.push(section.callout.body)
    }
    for (const step of section.steps ?? []) {
      chunks.push(step.text)
      if (step.detail) chunks.push(step.detail)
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
    for (const faq of section.faqs ?? []) chunks.push(faq.q, faq.a)
  }
  for (const media of allMedia(article)) {
    chunks.push(media.alt)
    if (media.caption) chunks.push(media.caption)
  }
  return chunks.join('\n')
}

describe('Help Centre v2 structure & content guardrails', () => {
  it('uses support@kanvise.com as the official support address', () => {
    expect(SUPPORT_EMAIL).toBe('support@kanvise.com')
  })

  it('has unique slugs, valid collections, valid related links, and ISO lastVerified dates', () => {
    const slugs = helpGuides.map((guide) => guide.slug)
    const collectionIds = helpCollections.map((c) => c.id)
    expect(new Set(slugs).size).toBe(slugs.length)
    for (const collection of helpCollections) {
      expect(articlesByCollection(collection.id).length, `Collection "${collection.id}" should have at least one guide`).toBeGreaterThan(0)
    }

    for (const guide of helpGuides) {
      expect(guide.related.filter((slug) => !slugs.includes(slug))).toEqual([])
      expect(collectionIds).toContain(guide.collection)
      expect(guide.owner.trim().length).toBeGreaterThan(0)
      expect(guide.lastVerified).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(guide.sections.length).toBeGreaterThan(0)
      const sectionIds = guide.sections.map((s) => s.id)
      expect(new Set(sectionIds).size).toBe(sectionIds.length)
    }
  })

  it('contains zero banned legacy words and zero raw backticks in visible prose', () => {
    for (const article of helpArticles) {
      const prose = visibleProse(article)
      expect(prose, `Article "${article.slug}" must not contain raw backticks; use real links instead`).not.toContain('`')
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

  it('verifies every screenshot and walkthrough clip exists on disk with non-empty size', () => {
    for (const article of helpArticles) {
      const mediaList = allMedia(article)
      expect(mediaList.length, `Article "${article.slug}" must include at least one visual`).toBeGreaterThan(0)
      for (const media of mediaList) {
        const diskPath = path.join(REPO_ROOT, 'web', 'public', media.src.replace(/^\//, ''))
        expect(fs.existsSync(diskPath), `Missing media file "${diskPath}" in "${article.slug}"`).toBe(true)
        expect(fs.statSync(diskPath).size, `Empty media file "${diskPath}"`).toBeGreaterThan(0)
        if (media.kind === 'video') {
          const posterPath = path.join(REPO_ROOT, 'web', 'public', media.poster.replace(/^\//, ''))
          expect(fs.existsSync(posterPath), `Missing video poster "${posterPath}"`).toBe(true)
        }
      }
    }

    for (const symptom of classroomSymptoms) {
      const symptomMedia = [
        ...(symptom.media ? [symptom.media] : []),
        ...symptom.steps.flatMap((s) => (s.media ? [s.media] : [])),
      ]
      expect(symptomMedia.length, `Classroom symptom "${symptom.id}" must include at least one picture reference`).toBeGreaterThan(0)
      for (const media of symptomMedia) {
        const diskPath = path.join(REPO_ROOT, 'web', 'public', media.src.replace(/^\//, ''))
        expect(fs.existsSync(diskPath), `Missing classroom help image "${diskPath}"`).toBe(true)
        expect(fs.statSync(diskPath).size, `Empty classroom help image "${diskPath}"`).toBeGreaterThan(0)
      }
    }
  })
})

describe('Help Centre search', () => {
  it('matches titles, synonyms, everyday phrasing, and 1-edit typos', () => {
    expect(searchGuides('add a tutor').map((g) => g.slug)).toContain('invite-your-team')
    expect(searchGuides('teacher').map((g) => g.slug)).toContain('invite-your-team')
    expect(searchGuides('csv').map((g) => g.slug)).toContain('add-students')
    expect(searchGuides('calendly').map((g) => g.slug)).toContain('availability-and-calendly')
    expect(searchGuides('paid booking').map((g) => g.slug)).toContain('booking-links')
    expect(searchGuides('paystack').map((g) => g.slug)).toContain('connect-bank-account')
    expect(searchGuides('assignment').map((g) => g.slug)).toContain('student-homework')
    expect(searchGuides('join here instead').map((g) => g.slug)).toContain('classroom-links-and-entry')
    expect(searchGuides('permissions').map((g) => g.slug)).toContain('who-can-see-what')
    expect(searchGuides('tour').map((g) => g.slug)).toContain('understanding-kanvise')
    expect(searchArticles(helpArticles, 'studnt').map((h) => h.article.slug)).toContain('add-students')
    expect(searchGuides('zebra')).toEqual([])
    expect(searchGuides('   ')).toHaveLength(helpGuides.length)
  })

  it('sanitizes emails and long digit strings before analytics', () => {
    expect(sanitizeHelpQuery('  ada@example.com 0123456789  ')).toBe('[email] [number]')
  })
})
