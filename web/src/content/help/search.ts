import type { HelpArticle } from './schema'

const PHONETIC_EXPANSIONS: Record<string, string[]> = {
  mic: ['microphone', 'audio', 'sound'],
  microfone: ['microphone', 'audio'],
  cam: ['camera', 'video'],
  vid: ['video', 'camera'],
  pay: ['paid', 'payment', 'payments', 'payout', 'paystack'],
  inv: ['invite', 'invitation', 'invoice'],
  csv: ['import', 'spreadsheet', 'excel'],
  wa: ['whatsapp'],
  cal: ['calendar', 'calendly'],
  staff: ['tutor', 'tutors', 'team', 'admin'],
  teacher: ['tutor', 'tutors'],
  teachers: ['tutor', 'tutors'],
}

function tokenize(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

/** Returns true if `a` and `b` are within Levenshtein distance 1 (handles single-char typos). */
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true
  const lenDiff = Math.abs(a.length - b.length)
  if (lenDiff > 1) return false
  if (a.length < 4 || b.length < 4) return false

  let i = 0
  let j = 0
  let edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++
      j++
    } else {
      edits++
      if (edits > 1) return false
      if (a.length > b.length) i++
      else if (b.length > a.length) j++
      else {
        i++
        j++
      }
    }
  }
  if (i < a.length || j < b.length) edits++
  return edits <= 1
}

function articleBodyText(article: HelpArticle): string {
  const parts: string[] = [article.intro, ...(article.prerequisites ?? [])]
  for (const section of article.sections) {
    parts.push(section.heading)
    if (section.text) parts.push(section.text)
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
      for (const row of section.comparison.rows) parts.push(...row)
    }
    if (section.matrix) {
      for (const row of section.matrix.rows) {
        parts.push(row.capability)
        if (row.detail) parts.push(row.detail)
      }
    }
    if (section.faqs) {
      for (const faq of section.faqs) parts.push(faq.q, faq.a)
    }
  }
  return parts.join(' ').toLowerCase()
}

export type HelpSearchHit = {
  article: HelpArticle
  score: number
}

/**
 * Ranks articles across title, summary, synonyms, and body copy with
 * phonetic expansion and 1-edit typo tolerance on words >= 4 characters.
 */
export function searchArticles(articles: HelpArticle[], rawQuery: string): HelpSearchHit[] {
  const query = rawQuery.trim().toLowerCase()
  if (!query) return articles.map((article) => ({ article, score: 1 }))

  const rawTokens = tokenize(query)
  if (!rawTokens.length) return articles.map((article) => ({ article, score: 1 }))

  const hits: HelpSearchHit[] = []

  for (const article of articles) {
    const title = article.title.toLowerCase()
    const summary = article.summary.toLowerCase()
    const synonyms = article.synonyms.map((item) => item.toLowerCase())
    const body = articleBodyText(article)
    const vocabWords = new Set([
      ...tokenize(title),
      ...tokenize(summary),
      ...synonyms.flatMap((s) => tokenize(s)),
      ...tokenize(body),
    ])

    let total = 0
    let matchedTokens = 0

    if (title.includes(query)) total += 120
    if (synonyms.some((s) => s === query || s.includes(query))) total += 95
    if (summary.includes(query)) total += 60

    for (const token of rawTokens) {
      const variants = [token, ...(PHONETIC_EXPANSIONS[token] ?? [])]
      let tokenScore = 0

      for (const variant of variants) {
        if (title.includes(variant)) tokenScore = Math.max(tokenScore, 45)
        if (synonyms.some((s) => s.includes(variant))) tokenScore = Math.max(tokenScore, 40)
        if (summary.includes(variant)) tokenScore = Math.max(tokenScore, 24)
        if (body.includes(variant)) tokenScore = Math.max(tokenScore, 14)

        if (tokenScore === 0 && variant.length >= 4) {
          for (const word of vocabWords) {
            if (withinOneEdit(variant, word)) {
              tokenScore = 18
              break
            }
          }
        }
      }

      if (tokenScore > 0) {
        matchedTokens++
        total += tokenScore
      }
    }

    if (matchedTokens === rawTokens.length && total > 0) {
      hits.push({ article, score: total })
    }
  }

  return hits.sort((a, b) => b.score - a.score)
}

/** Scrubs emails and long digit sequences before sending a search query to analytics. */
export function sanitizeHelpQuery(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, '[email]')
    .replace(/\d{6,}/g, '[number]')
    .slice(0, 80)
}
