import { describe, expect, it } from 'vitest'
import { COURSE_COLOURS, leastUsedColour } from './course-palette'
import { SAMPLE_PLAN, SAMPLE_PROPOSALS, SAMPLE_STUDENTS, sampleCoveredPerStudent, sampleLastChange, samplePlanJson, sampleTopicStatuses } from './sample-course'
import { progressOf } from './topic-status'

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

  it('shows 12 of 32 topics covered: Alex 6 and Casey 18, averaged', () => {
    const keys = SAMPLE_PLAN.flatMap((module) => module.topics.map((topic) => topic.key))
    const per = sampleCoveredPerStudent(keys)
    expect(per).toEqual([{ student_id: 'sample-alex', covered: 6 }, { student_id: 'sample-casey', covered: 18 }])
    expect(progressOf(per.map((row) => row.covered), 32)).toMatchObject({ covered: 12, total: 32, percent: 38, average: true })
    expect(Object.keys(sampleTopicStatuses())).toEqual(SAMPLE_STUDENTS.map((student) => student.id))
  })

  it('counts only the sample topics that are still in the plan', () => {
    expect(sampleCoveredPerStudent(['m1t1', 'm5t1', 'm8t4'])).toEqual([{ student_id: 'sample-alex', covered: 1 }, { student_id: 'sample-casey', covered: 2 }])
  })

  it('uses every status, so the chips and the Review changes sheet can be seen', () => {
    const all = Object.values(sampleTopicStatuses()).flatMap((byTopic) => Object.values(byTopic))
    expect(new Set(all)).toEqual(new Set(['taught', 'knows_it', 'needs_work', 'next']))
    expect(sampleLastChange('needs_work').source).toBe('starting_check')
    expect(sampleLastChange('next').source).toBe('by_hand')
  })

  it('keeps each fixture key on its topic when the plan is stored, and proposes only for topics that exist', () => {
    const json = samplePlanJson()
    const keys = json.flatMap((module) => module.topics.map((topic) => topic.seed_key))
    expect(keys).toHaveLength(32)
    expect(new Set(keys).size).toBe(32)
    expect(json[0].topics[0]).toMatchObject({ seed_key: 'm1t1', objectives: expect.any(Array) })
    for (const proposal of SAMPLE_PROPOSALS) expect(keys).toContain(proposal.topic_key)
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
