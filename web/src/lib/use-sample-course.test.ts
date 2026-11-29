import { describe, expect, it } from 'vitest'
import { pickCourseToPlan } from './use-sample-course'

describe('Setup: which course Build plan opens', () => {
  it('opens the first course that has no plan yet', () => {
    expect(pickCourseToPlan([{ id: 'a', plan: { covered: 1, total: 3 } }, { id: 'b', plan: null }, { id: 'c', plan: null }])?.id).toBe('b')
  })
  it('opens the first course when every course has a plan, and nothing when there is none', () => {
    expect(pickCourseToPlan([{ id: 'a', plan: {} }, { id: 'b', plan: {} }])?.id).toBe('a')
    expect(pickCourseToPlan([])).toBeNull()
  })
})
