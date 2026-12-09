export * from './schema'
export * from './paths'
export * from './troubleshooting'
export * from './search'

import type { HelpArticle, HelpCollectionId } from './schema'
import { scheduleALessonArticle } from './articles/schedule-a-lesson'
import { bookingLinksAndCalendlyArticle } from './articles/booking-links-and-calendly'
import { getPaidArticle } from './articles/get-paid'
import { sendAPaymentLinkArticle } from './articles/send-a-payment-link'
import { lessonSummariesArticle } from './articles/lesson-summaries'
import { coursesAndPlansArticle } from './articles/courses-and-plans'
import { addStudentsArticle } from './articles/add-students'
import { inviteYourTeamArticle } from './articles/invite-your-team'
import { whoCanSeeWhatArticle } from './articles/who-can-see-what'
import { testYourClassroomArticle } from './articles/test-your-classroom'
import { classroomLinksAndEntryArticle } from './articles/classroom-links-and-entry'
import { studentsJoiningArticle } from './articles/students-joining'
import { studentHomeworkArticle } from './articles/student-homework'
import { searchArticles } from './search'

export const helpArticles: HelpArticle[] = [
  scheduleALessonArticle,
  bookingLinksAndCalendlyArticle,
  getPaidArticle,
  sendAPaymentLinkArticle,
  lessonSummariesArticle,
  coursesAndPlansArticle,
  addStudentsArticle,
  inviteYourTeamArticle,
  whoCanSeeWhatArticle,
  testYourClassroomArticle,
  classroomLinksAndEntryArticle,
  studentsJoiningArticle,
  studentHomeworkArticle,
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
