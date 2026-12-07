export * from './schema'
export * from './paths'
export * from './troubleshooting'
export * from './search'

import type { HelpArticle, HelpCollectionId } from './schema'
import { lessonSummariesArticle } from './articles/lesson-summaries'
import { whoCanSeeWhatArticle } from './articles/who-can-see-what'
import { studentsJoiningArticle } from './articles/students-joining'
import { getPaidArticle } from './articles/get-paid'
import { coreGuides } from './articles/core-guides'
import { searchArticles } from './search'

export const helpArticles: HelpArticle[] = [
  lessonSummariesArticle,
  whoCanSeeWhatArticle,
  studentsJoiningArticle,
  getPaidArticle,
  ...coreGuides,
]

/** Backwards-compatible alias for existing callers and tests. */
export const helpGuides = helpArticles

export const findArticle = (slug: string) =>
  helpArticles.find((article) => article.slug === slug) ?? null

export const findGuide = findArticle

export const articlesByCollection = (collection: HelpCollectionId) =>
  helpArticles.filter((article) => article.collection === collection)

export const searchGuides = (query: string) =>
  searchArticles(helpArticles, query).map((hit) => hit.article)
