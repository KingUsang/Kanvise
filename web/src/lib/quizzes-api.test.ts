import { describe, expect, it } from 'vitest'
import { validateQuizQuestions } from './quizzes-api'

const complete = {
  body: 'What is 2 + 2?',
  options: [{ body: '3', is_correct: false }, { body: '4', is_correct: true }],
}

describe('validateQuizQuestions', () => {
  it('needs a topic on a course quiz', () => {
    expect(validateQuizQuestions([complete])).toEqual([{ question_index: 0, kind: 'missing_topic' }])
  })

  it('needs no topic on a one-off lesson quiz, which has no course plan', () => {
    expect(validateQuizQuestions([complete], { topicsRequired: false })).toEqual([])
  })

  it('still needs text, two options and a correct answer without a course', () => {
    const kinds = validateQuizQuestions([{ body: '', options: [{ body: 'a', is_correct: false }] }], { topicsRequired: false }).map((e) => e.kind)
    expect(kinds).toEqual(['missing_body', 'missing_options', 'missing_correct'])
  })
})
