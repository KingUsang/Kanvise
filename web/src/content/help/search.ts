import type { HelpAudience, HelpArticle } from './schema'

export type HelpSearchResult = {
  article: HelpArticle
  score: number
  matchedSnippet: string
}

const STOP_WORDS = new Set(['a', 'an', 'the', 'to', 'of', 'in', 'on', 'for', 'my', 'i', 'do', 'how', 'is', 'are', 'it', 'and', 'or', 'with'])

/**
 * Everyday phrasing and legacy words mapped to canonical search tokens.
 * Kept strictly in search expansion so article prose stays 100% pure Kanvise vocabulary.
 */
const SYNONYM_MAP: Record<string, string[]> = {
  mic: ['microphone', 'audio', 'sound', 'camera'],
  microfone: ['microphone', 'audio', 'sound'],
  audio: ['microphone', 'sound', 'hear', 'echo', 'speaker'],
  sound: ['microphone', 'audio', 'hear', 'echo'],
  hear: ['microphone', 'audio', 'sound', 'speaker'],
  video: ['camera', 'webcam', 'classroom', 'recording'],
  webcam: ['camera', 'classroom'],
  safari: ['iphone', 'ipad', 'ios', 'browser', 'camera'],
  ipad: ['safari', 'iphone', 'ios', 'browser'],
  iphone: ['safari', 'ipad', 'ios', 'browser'],
  charge: ['paid', 'payment', 'paystack', 'price', 'money'],
  fee: ['fees', 'payment', 'paystack', 'payout'],
  fees: ['fee', 'payment', 'paystack', 'payout'],
  invoice: ['payment', 'paid', 'link', 'money'],
  bank: ['payout', 'paystack', 'money', 'account'],
  payout: ['bank', 'payment', 'paystack', 'money'],
  refund: ['payment', 'paystack', 'money'],
  csv: ['import', 'spreadsheet', 'excel', 'students'],
  excel: ['import', 'spreadsheet', 'csv', 'students'],
  spreadsheet: ['import', 'csv', 'students'],
  assignment: ['homework', 'hand in'],
  assignments: ['homework', 'hand in'],
  learner: ['student', 'students'],
  learners: ['student', 'students'],
  class: ['lesson', 'course', 'classroom'],
  session: ['lesson', 'classroom'],
  report: ['summary', 'lesson summary'],
  permissions: ['who can see', 'privacy', 'admin', 'tutor', 'role'],
  privacy: ['who can see', 'permissions', 'notes', 'consent'],
  ai: ['kavi', 'draft', 'summary'],
  whatsapp: ['link', 'share', 'student'],
}

/** Fast 1-edit typo check for words >= 4 chars (insert, delete, substitute, adjacent swap). */
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  let j = 0
  let edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1
      j += 1
      continue
    }
    // Adjacent transposition counts as 1 edit (e.g. "calender" / "lesosn").
    if (i + 1 < a.length && j + 1 < b.length && a[i] === b[j + 1] && a[i + 1] === b[j]) {
      edits += 1
      if (edits > 1) return false
      i += 2
      j += 2
      continue
    }
    edits += 1
    if (edits > 1) return false
    if (a.length > b.length) i += 1
    else if (b.length > a.length) j += 1
    else {
      i += 1
      j += 1
    }
  }
  if (i < a.length || j < b.length) edits += 1
  return edits <= 1
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

function tokenMatchesCorpus(queryWord: string, corpusText: string, corpusWords: string[]): number {
  if (corpusText.includes(queryWord)) return 1
  const synonyms = SYNONYM_MAP[queryWord] ?? []
  for (const synonym of synonyms) {
    if (corpusText.includes(synonym)) return 0.85
  }
  if (queryWord.length >= 4) {
    for (const candidate of corpusWords) {
      if (candidate.length >= 4 && withinOneEdit(queryWord, candidate)) return 0.7
    }
  }
  return 0
}

function articleBodyText(article: HelpArticle): string {
  const parts: string[] = [article.whyThisMatters]
  for (const section of article.sections) {
    parts.push(section.heading)
    if (section.text) parts.push(section.text)
    if (section.tip) parts.push(section.tip)
    if (section.callout) {
      if (section.callout.title) parts.push(section.callout.title)
      parts.push(section.callout.body)
    }
    if (section.steps) {
      for (const step of section.steps) {
        parts.push(step.text)
        if (step.detail) parts.push(step.detail)
      }
    }
    if (section.comparison) {
      parts.push(section.comparison.caption, ...section.comparison.columns)
      for (const row of section.comparison.rows) parts.push(...row)
    }
    if (section.matrix) {
      parts.push(section.matrix.caption, ...section.matrix.columns)
      for (const row of section.matrix.rows) {
        parts.push(row.capability)
        if (row.detail) parts.push(row.detail)
        for (const cell of row.values) parts.push(cell.label)
      }
    }
    if (section.faqs) {
      for (const faq of section.faqs) parts.push(faq.q, faq.a)
    }
  }
  return parts.join(' ').replace(/\*\*/g, '')
}

/** Privacy-safe query normalization for PostHog `help_searched` (strips emails & long numbers). */
export function sanitizeHelpQuery(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\S+@\S+\.\S+/g, '[email]')
    .replace(/\d{6,}/g, '[number]')
    .replace(/\s+/g, ' ')
    .slice(0, 80)
}

export function searchArticles(
  articles: HelpArticle[],
  query: string,
  audience?: HelpAudience | 'all',
): HelpSearchResult[] {
  const scoped = audience && audience !== 'all'
    ? articles.filter((item) => item.audience === audience)
    : articles
  const rawTokens = tokenize(query)
  if (!rawTokens.length) {
    return scoped.map((article) => ({ article, score: 1, matchedSnippet: article.summary }))
  }
  const meaningful = rawTokens.filter((token) => !STOP_WORDS.has(token))
  const tokens = meaningful.length ? meaningful : rawTokens

  const results: HelpSearchResult[] = []
  for (const article of scoped) {
    const titleLower = article.title.toLowerCase()
    const summaryLower = article.summary.toLowerCase()
    const synonymsLower = article.synonyms.join(' ').toLowerCase()
    const headingsLower = article.sections.map((s) => s.heading).join(' ').toLowerCase()
    const bodyLower = articleBodyText(article).toLowerCase()
    const fullLower = `${titleLower} ${summaryLower} ${synonymsLower} ${bodyLower}`
    const fullWords = Array.from(new Set(tokenize(fullLower)))

    let totalScore = 0
    let allMatched = true
    for (const token of tokens) {
      let best = 0
      const titleHit = tokenMatchesCorpus(token, titleLower, tokenize(titleLower))
      if (titleHit > 0) best = Math.max(best, titleHit * 10)
      const synHit = tokenMatchesCorpus(token, synonymsLower, tokenize(synonymsLower))
      if (synHit > 0) best = Math.max(best, synHit * 8)
      const sumHit = tokenMatchesCorpus(token, summaryLower, tokenize(summaryLower))
      if (sumHit > 0) best = Math.max(best, sumHit * 6)
      const headHit = tokenMatchesCorpus(token, headingsLower, tokenize(headingsLower))
      if (headHit > 0) best = Math.max(best, headHit * 5)
      const bodyHit = tokenMatchesCorpus(token, bodyLower, fullWords)
      if (bodyHit > 0) best = Math.max(best, bodyHit * 3)

      if (best === 0) {
        allMatched = false
        break
      }
      totalScore += best
    }

    if (!allMatched) continue

    // Bonus for exact phrase match in title or summary
    const normalizedPhrase = rawTokens.join(' ')
    if (titleLower.includes(normalizedPhrase)) totalScore += 12
    else if (summaryLower.includes(normalizedPhrase)) totalScore += 6

    // Find best matching section heading/snippet for search preview
    const matchingSection = article.sections.find((section) => {
      const sectionText = `${section.heading} ${section.text ?? ''}`.toLowerCase()
      return tokens.some((token) => sectionText.includes(token))
    })
    const matchedSnippet = matchingSection?.text
      ? `${matchingSection.heading} — ${matchingSection.text}`
      : article.summary

    results.push({ article, score: totalScore, matchedSnippet })
  }

  return results.sort((a, b) => b.score - a.score)
}
