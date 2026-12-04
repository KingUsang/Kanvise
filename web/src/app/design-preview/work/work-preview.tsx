'use client'

import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HomeworkListClient } from '@/components/dashboard/homework/homework-list-client'
import { HomeworkPageClient } from '@/components/dashboard/homework/homework-page-client'
import { QuizzesListClient } from '@/components/dashboard/quizzes/quizzes-list-client'
import { QuizPageClient } from '@/components/dashboard/quizzes/quiz-page-client'
import { SetHomeworkDialog } from '@/components/dashboard/homework/set-homework-dialog'
import type { HomeworkDetail, HomeworkListItem } from '@/lib/homework-api'
import type { QuizDetail, QuizListItem } from '@/lib/quizzes-api'
import { ShellPreview } from '../shell/shell-preview'

const day = (d: number, h = 17) => new Date(Date.UTC(2037, 2, d, h)).toISOString()

const HOMEWORK: HomeworkListItem[] = [
  { id: 'hw-1', course_id: 'c-1', title: 'Factorising quadratics: set A', deadline_at: day(3), status: 'open', handed_in: 6, to_mark: 3 },
  { id: 'hw-2', course_id: 'c-2', title: 'Forces worksheet', deadline_at: day(1), status: 'past_due', handed_in: 1, to_mark: 1 },
  { id: 'hw-3', course_id: 'c-3', title: 'Cell diagram labelling', deadline_at: day(6), status: 'open', handed_in: 0, to_mark: 0 },
  { id: 'hw-4', course_id: 'c-1', title: 'Indices practice', deadline_at: day(-3), status: 'closed', handed_in: 3, to_mark: 0 },
]

const HOMEWORK_DETAIL: HomeworkDetail = {
  id: 'hw-1', course_id: 'c-1', title: 'Factorising quadratics: set A',
  description: 'Complete questions 1 to 12 and show your working. Upload a photo of your page or type your answers.',
  deadline_at: day(3), status: 'open', hand_in_mode: 'both', marking_mode: 'mark', max_mark: 20, lesson_id: null, topic_ids: [], closed_at: null,
  students: [
    { id: 's-1', first_name: 'Alex', last_name: 'Thompson', status: 'handed_in', is_late: false, submitted_at: day(2, 9), score: null, feedback: null, reviewed_at: null, redo_asked_at: null, submission_id: 'sub-1' },
    { id: 's-2', first_name: 'Casey', last_name: 'Davis', status: 'marked', is_late: false, submitted_at: day(2, 8), score: 17, feedback: 'Clear working throughout.', reviewed_at: day(2, 12), redo_asked_at: null, submission_id: 'sub-2' },
    { id: 's-5', first_name: 'Amara', last_name: 'Okafor', status: 'marked', is_late: false, submitted_at: day(1, 18), score: 19, feedback: 'Excellent. Try the stretch questions next.', reviewed_at: day(2, 10), redo_asked_at: null, submission_id: 'sub-5' },
    { id: 's-6', first_name: 'Tunde', last_name: 'Bello', status: 'marked', is_late: false, submitted_at: day(2, 15), score: 12, feedback: 'Check your signs when the constant is negative.', reviewed_at: day(2, 18), redo_asked_at: null, submission_id: 'sub-6' },
    { id: 's-7', first_name: 'Grace', last_name: 'Adeyemi', status: 'redo_asked', is_late: false, submitted_at: day(1, 20), score: null, feedback: 'Questions 7 to 12 again, please.', reviewed_at: day(2, 9), redo_asked_at: day(2, 9), submission_id: 'sub-7' },
    { id: 's-4', first_name: 'Eli', last_name: 'Park', status: 'handed_in', is_late: true, submitted_at: day(4, 20), score: null, feedback: null, reviewed_at: null, redo_asked_at: null, submission_id: 'sub-4' },
    { id: 's-3', first_name: 'Dana', last_name: 'Lee', status: 'not_handed_in', is_late: false, submitted_at: null, score: null, feedback: null, reviewed_at: null, redo_asked_at: null, submission_id: null },
  ],
}

const HOMEWORK_SOLO: HomeworkDetail = {
  ...HOMEWORK_DETAIL, id: 'hw-solo', course_id: 'c-2', title: 'Forces worksheet',
  description: 'Answer all eight questions. For 5 to 8, draw the force diagram first, then work out the resultant force.',
  max_mark: 10,
  students: [
    { id: 's-2', first_name: 'Casey', last_name: 'Davis', status: 'marked', is_late: false, submitted_at: day(2, 18), score: 8, feedback: 'Your diagrams are much clearer now. On question 7, add the arrow for friction before you subtract.', reviewed_at: day(3, 9), redo_asked_at: null, submission_id: 'sub-s2' },
  ],
}
const HOMEWORK_SOLO_WAITING: HomeworkDetail = {
  ...HOMEWORK_SOLO, id: 'hw-solo-waiting', title: 'Cell diagram labelling', max_mark: 12,
  description: 'Label the plant and animal cell diagrams in the worksheet, then write one sentence on what each part does.',
  students: [{ ...HOMEWORK_SOLO.students[0], status: 'not_handed_in', submitted_at: null, score: null, feedback: null, reviewed_at: null, submission_id: null }],
}

const QUIZZES: QuizListItem[] = [
  { id: 'q-sent', course_id: 'c-1', title: 'Algebra check-in', status: 'sent', due_at: day(5), sent_at: day(1), closed_at: null, created_at: day(1), attempts: { total: 7, done: 5 } },
  { id: 'q-2', course_id: 'c-2', title: 'Forces and motion quiz', status: 'sent', due_at: day(7), sent_at: day(2), closed_at: null, created_at: day(2), attempts: { total: 2, done: 0 } },
]
const QUIZ_DRAFTS: QuizListItem[] = [
  { id: 'q-draft', course_id: 'c-3', title: 'Cell structure basics', status: 'draft', due_at: null, sent_at: null, closed_at: null, created_at: day(2), attempts: { total: 0, done: 0 } },
]

const question = (n: number, body: string, options: string[], correct: number, topic = 'p-1') => ({
  id: `qq-${n}`, position: n, body, topic_id: topic, explanation: 'Factorise, then set each bracket to zero.', kavi_drafted: n === 2, checked: true,
  options: options.map((text, i) => ({ id: `qq-${n}-o${i}`, position: i, body: text, is_correct: i === correct })),
})

const QUIZ_DETAIL: QuizDetail = {
  id: 'q-sent', course_id: 'c-1', title: 'Algebra check-in', status: 'sent', due_at: day(5), show_answers: true, shuffle_options: false, sent_at: day(1), closed_at: null,
  questions: [
    question(1, 'Solve x² − 5x + 6 = 0', ['x = 2 or 3', 'x = −2 or −3', 'x = 1 or 6', 'x = 5'], 0),
    question(2, 'Factorise x² + 7x + 12', ['(x + 3)(x + 4)', '(x + 2)(x + 6)', '(x − 3)(x − 4)', '(x + 1)(x + 12)'], 0),
    question(3, 'What is the value of 3⁰?', ['0', '1', '3', 'Undefined'], 1, 'p-2'),
    question(4, 'Simplify 2⁵ × 2³', ['2⁸', '2¹⁵', '4⁸', '2²'], 0, 'p-2'),
    question(5, 'Simplify √50', ['5√2', '25√2', '10√5', '2√5'], 0, 'p-3'),
  ],
  students: [
    { id: 's-5', first_name: 'Amara', last_name: 'Okafor', status: 'done', score: 5, total: 5, is_late: false, started_at: day(2, 9), finished_at: day(2, 9) },
    { id: 's-1', first_name: 'Alex', last_name: 'Thompson', status: 'done', score: 4, total: 5, is_late: false, started_at: day(2, 9), finished_at: day(2, 9) },
    { id: 's-2', first_name: 'Casey', last_name: 'Davis', status: 'done', score: 3, total: 5, is_late: false, started_at: day(2, 10), finished_at: day(2, 10) },
    { id: 's-6', first_name: 'Tunde', last_name: 'Bello', status: 'done', score: 2, total: 5, is_late: true, started_at: day(6, 10), finished_at: day(6, 10) },
    { id: 's-7', first_name: 'Grace', last_name: 'Adeyemi', status: 'done', score: 4, total: 5, is_late: false, started_at: day(3, 16), finished_at: day(3, 16) },
    { id: 's-4', first_name: 'Eli', last_name: 'Park', status: 'in_progress', score: null, total: null, is_late: false, started_at: day(4, 18), finished_at: null },
    { id: 's-3', first_name: 'Dana', last_name: 'Lee', status: 'not_started', score: null, total: null, is_late: false, started_at: null, finished_at: null },
  ],
  summary: { total: 7, done: 5, avg_score: 3.6 },
  by_topic: [
    { topic_id: 'p-1', title: 'Quadratics', correct: 8, total: 10 },
    { topic_id: 'p-2', title: 'Laws of indices', correct: 7, total: 10 },
    { topic_id: 'p-3', title: 'Surds', correct: 2, total: 5 },
  ],
}
const QUIZ_DRAFT_DETAIL: QuizDetail = {
  ...QUIZ_DETAIL, id: 'q-draft', course_id: 'c-3', title: 'Cell structure basics', status: 'draft', due_at: null, sent_at: null,
  questions: QUIZ_DETAIL.questions.slice(0, 2), students: [], summary: { total: 0, done: 0, avg_score: null }, by_topic: [],
}

function seededClient() {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false, refetchOnMount: false, refetchOnWindowFocus: false } } })
  client.setQueryData(['homework-list', null, 'to_mark'], HOMEWORK.filter((h) => h.to_mark > 0))
  client.setQueryData(['homework-list', null, 'all'], HOMEWORK)
  client.setQueryData(['homework-list', null, 'past_due'], HOMEWORK.filter((h) => h.status === 'past_due'))
  client.setQueryData(['homework', null, 'hw-1'], HOMEWORK_DETAIL)
  client.setQueryData(['homework', null, 'hw-solo'], HOMEWORK_SOLO)
  client.setQueryData(['homework', null, 'hw-solo-waiting'], HOMEWORK_SOLO_WAITING)
  client.setQueryData(['quizzes-list', null, 'sent'], QUIZZES)
  client.setQueryData(['quizzes-list', null, 'drafts'], QUIZ_DRAFTS)
  client.setQueryData(['quizzes-list', null, 'closed'], [])
  client.setQueryData(['quiz', null, 'q-sent'], QUIZ_DETAIL)
  client.setQueryData(['quiz', null, 'q-draft'], QUIZ_DRAFT_DETAIL)
  client.setQueryData(['homework-courses', null], [{ id: 'c-1', name: 'Algebra 1' }, { id: 'c-2', name: 'Physics with Casey' }])
  client.setQueryData(['kavi', null, 'availability'], { configured: true, transcription_configured: false, can_manage_settings: true, features: { homework_suggestion: true }, settings: {} })
  return client
}

const PATHS: Record<string, string> = {
  'homework-list': '/dashboard/homework', 'homework-list-all': '/dashboard/homework', homework: '/dashboard/homework/hw-1', 'set-homework': '/dashboard/homework', 'set-homework-course': '/dashboard/homework/hw-solo', 'homework-solo': '/dashboard/homework/hw-solo', 'homework-solo-waiting': '/dashboard/homework/hw-solo-waiting',
  quizzes: '/dashboard/quizzes', 'quizzes-drafts': '/dashboard/quizzes', 'quiz-sent': '/dashboard/quizzes/q-sent', 'quiz-draft': '/dashboard/quizzes/q-draft',
}

function Screen({ view }: { view: string }) {
  if (view === 'homework') return <HomeworkPageClient homeworkId="hw-1" />
  if (view === 'set-homework') return <><HomeworkListClient /><SetHomeworkDialog open onClose={() => undefined} onSuccess={() => undefined} /></>
  if (view === 'set-homework-course') return <><HomeworkPageClient homeworkId="hw-solo" /><SetHomeworkDialog open courseId="c-2" courseName="Physics with Casey" onClose={() => undefined} onSuccess={() => undefined} /></>
  if (view === 'homework-solo') return <HomeworkPageClient homeworkId="hw-solo" />
  if (view === 'homework-solo-waiting') return <HomeworkPageClient homeworkId="hw-solo-waiting" />
  if (view === 'quizzes' || view === 'quizzes-drafts') return <QuizzesListClient />
  if (view === 'quiz-sent') return <QuizPageClient quizId="q-sent" />
  if (view === 'quiz-draft') return <QuizPageClient quizId="q-draft" />
  return <HomeworkListClient />
}

export function WorkPreview({ view }: { view: string }) {
  const [client] = useState(seededClient)
  return (
    <QueryClientProvider client={client}>
      <ShellPreview
        options={{ role: 'admin', rail: false, long: false, read: true, pending: 0, signedOut: false, path: PATHS[view] ?? '/dashboard/homework', badge: '0' }}
        content={<Screen view={view} />}
      />
    </QueryClientProvider>
  )
}
