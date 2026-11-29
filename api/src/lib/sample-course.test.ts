import { describe, expect, it } from 'vitest'
import { COURSE_COLOURS, leastUsedColour } from './course-palette'
import { SAMPLE_PLAN, SAMPLE_STUDENTS, sampleCoveredEveryone, sampleTopicStatuses } from './sample-course'

describe('sample course fixture', () => {
  it('has the plan the spec shows: 8 modules, 32 topics and 96 objectives', () => {
    const topics = SAMPLE_PLAN.flatMap((module) => module.topics)
    expect(SAMPLE_PLAN).toHaveLength(8)
    expect(topics).toHaveLength(32)
    expect(topics.reduce((sum, topic) => sum + topic.objectives.length, 0)).toBe(96)
    expect(new Set(topics.map((topic) => topic.key)).size).toBe(32)
    expect(SAMPLE_PLAN.every((module) => module.title && module.description && module.topics.length === 4)).toBe(true)
  })

  it('names no exam board or country', () => {
    const text = JSON.stringify(SAMPLE_PLAN).toLowerCase()
    for (const word of ['gcse', 'waec', 'neco', 'sat ', 'igcse', 'a-level', 'ss2', 'year 9']) expect(text).not.toContain(word)
  })

  it('counts the topics every student has covered: 12 of 32', () => {
    expect(sampleCoveredEveryone()).toEqual({ covered: 12, total: 32 })
    const statuses = sampleTopicStatuses()
    expect(Object.keys(statuses)).toEqual(SAMPLE_STUDENTS.map((student) => student.id))
  })

  it('gives the sample people ids that no database write can accept', () => {
    for (const student of SAMPLE_STUDENTS) expect(student.id).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/i)
    expect(SAMPLE_STUDENTS.map((student) => student.is_demo)).toEqual([true, true])
  })
})

describe('course palette', () => {
  it('holds 11 distinct colours and none is orange', () => {
    expect(COURSE_COLOURS).toHaveLength(11)
    expect(new Set(COURSE_COLOURS).size).toBe(11)
    expect(COURSE_COLOURS).not.toContain('orange')
  })

  it('suggests the colour fewest courses use, in palette order on a tie', () => {
    expect(leastUsedColour([])).toBe('indigo')
    expect(leastUsedColour(['indigo', 'indigo', 'teal'])).toBe('purple')
    expect(leastUsedColour(COURSE_COLOURS.slice(0, 10).map((colour) => colour))).toBe('lime')
    expect(leastUsedColour([...COURSE_COLOURS, 'indigo', null, 'unknown'])).toBe('teal')
  })
})
