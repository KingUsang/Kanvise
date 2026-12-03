import { describe, expect, it } from 'vitest'
import { studentMessageCopy, tutorMessageCopy } from './lesson-exceptions'

describe('lesson exception notification copy (NTF-213–218)', () => {
  it('keeps tutor and student assistance messages distinct', () => {
    expect(tutorMessageCopy('running_late', 'Michael')).toContain('Michael')
    expect(tutorMessageCopy('starting_now', 'Michael')).toBe('Michael is starting your lesson now.')
    expect(studentMessageCopy('need_another_time', 'Casey', '4:00 PM')).toBe('Casey needs another time for your 4:00 PM lesson.')
  })
})
