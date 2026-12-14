export * from './schema'
export * from './troubleshooting'
export * from './search'

import type { HelpArticle, HelpCollectionId } from './schema'
import { understandingKanviseArticle } from './articles/understanding-kanvise'
import { starterGuideTutorArticle } from './articles/starter-guide-tutor'
import { starterGuideAgencyArticle } from './articles/starter-guide-agency'
import { whoCanSeeWhatArticle } from './articles/who-can-see-what'
import { inviteYourTeamArticle } from './articles/invite-your-team'
import { addStudentsArticle } from './articles/add-students'
import { scheduleALessonArticle } from './articles/schedule-a-lesson'
import { bookingLinksArticle } from './articles/booking-links'
import { availabilityAndCalendlyArticle } from './articles/availability-and-calendly'
import { lessonSummariesArticle } from './articles/lesson-summaries'
import { connectBankAccountArticle } from './articles/connect-bank-account'
import { sendAPaymentLinkArticle } from './articles/send-a-payment-link'
import { currenciesFeesAndTrackingArticle } from './articles/currencies-fees-and-tracking'
import { coursesAndPlansArticle } from './articles/courses-and-plans'
import { homeworkQuizzesAndResourcesArticle } from './articles/homework-quizzes-and-resources'
import { testYourClassroomArticle } from './articles/test-your-classroom'
import { classroomLinksAndEntryArticle } from './articles/classroom-links-and-entry'
import { studentsJoiningArticle } from './articles/students-joining'
import { studentHomeworkArticle } from './articles/student-homework'
import { searchArticles } from './search'

export const helpArticles: HelpArticle[] = [
  // 1. Introduction to Kanvise
  understandingKanviseArticle,
  starterGuideTutorArticle,
  starterGuideAgencyArticle,
  whoCanSeeWhatArticle,
  // 2. Students, Tutors & Team
  inviteYourTeamArticle,
  addStudentsArticle,
  // 3. Lessons, Booking & Summaries
  scheduleALessonArticle,
  bookingLinksArticle,
  availabilityAndCalendlyArticle,
  lessonSummariesArticle,
  // 4. Payments & Payouts
  connectBankAccountArticle,
  sendAPaymentLinkArticle,
  currenciesFeesAndTrackingArticle,
  // 5. Courses, Homework & Quizzes
  coursesAndPlansArticle,
  homeworkQuizzesAndResourcesArticle,
  // 6. Classroom & Troubleshooting
  testYourClassroomArticle,
  classroomLinksAndEntryArticle,
  // 7. For Students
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
