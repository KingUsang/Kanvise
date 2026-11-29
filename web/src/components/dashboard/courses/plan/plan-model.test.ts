import { describe, expect, it } from 'vitest'
import { countsLine, coveredLine, differentNextLine, lastChangeLine, miniBarFilled, percentOf, planAsText, proposalSourceLine, reorder, segmentFill, shortCountsLine } from './plan-model'
import { groupPlan, PROPOSALS } from './plan-fixtures'

describe('plan wording and arithmetic', () => {
  it('writes counts, covered lines and percentages', () => {
    expect(countsLine({ modules: 8, topics: 32, objectives: 96 })).toBe('8 modules · 32 topics · 96 objectives')
    expect(countsLine({ modules: 1, topics: 1, objectives: 1 })).toBe('1 module · 1 topic · 1 objective')
    expect(shortCountsLine({ modules: 8, topics: 32 })).toBe('8 modules · 32 topics')
    expect(coveredLine(12, 32)).toBe('12 of 32 topics covered')
    expect(percentOf(12, 32)).toBe(38)
    expect(percentOf(0, 0)).toBe(0)
    expect(segmentFill(1, 4, 8)).toBe(2)
  })

  it('never fills the module bar before every topic is covered, and never leaves it empty after one', () => {
    expect(miniBarFilled(0, 6)).toBe(0)
    expect(miniBarFilled(1, 100)).toBe(1)
    expect(miniBarFilled(99, 100)).toBe(5)
    expect(miniBarFilled(6, 6)).toBe(6)
  })

  it('renumbers after a move and clamps the target', () => {
    const items = [{ id: 'a', position: 1 }, { id: 'b', position: 2 }, { id: 'c', position: 3 }]
    expect(reorder(items, 'c', 0).map((item) => `${item.id}${item.position}`)).toEqual(['c1', 'a2', 'b3'])
    expect(reorder(items, 'a', 9).map((item) => item.id)).toEqual(['b', 'c', 'a'])
    expect(reorder(items, 'zz', 0)).toBe(items)
  })

  it('writes the last change, the different-next line and the proposal source', () => {
    expect(lastChangeLine('needs_work', { source: 'starting_check', source_label: 'from the starting check', changed_at: '2026-11-26T09:00:00Z', why: null })).toBe('Needs work · from the starting check · 26 Nov')
    expect(lastChangeLine('none', null)).toBeNull()
    expect(differentNextLine([{ id: '1', first_name: 'Casey', last_name: 'D' }, { id: '2', first_name: 'Alex', last_name: 'T' }])).toBe('Casey and Alex have different next topics.')
    expect(proposalSourceLine(PROPOSALS[0])).toBe("From Casey's starting check")
    expect(proposalSourceLine({ ...PROPOSALS[0], student: { first_name: 'Chris', last_name: 'X' } })).toBe("From Chris' starting check")
  })

  it('exports modules, topics and objectives without statuses', () => {
    const text = planAsText('Mathematics · High School', groupPlan().modules)
    expect(text).toContain('1. Linear equations')
    expect(text).toContain('   - One-step equations')
    expect(text).toContain('      * Solve x + 5 = 12')
    expect(text).not.toMatch(/Taught|Knows it|Needs work|Next/)
  })
})
