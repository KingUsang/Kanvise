import { describe, expect, it } from 'vitest'
import { heldMessageBuilders } from './held-messages'
import { buildLessonCancelledRequest, registerLessonExceptionHeldBuilders, studentMessageCopy, tutorMessageCopy } from './lesson-exceptions'

describe('lesson exception notification copy (NTF-213–218)', () => {
  it('keeps tutor and student assistance messages distinct', () => {
    expect(tutorMessageCopy('running_late', 'Michael')).toContain('Michael')
    expect(tutorMessageCopy('starting_now', 'Michael')).toBe('Michael is starting your lesson now.')
    expect(studentMessageCopy('need_another_time', 'Casey', '4:00 PM')).toBe('Casey needs another time for your 4:00 PM lesson.')
  })

  it('registers canonical lesson cancellation with the held-message releaser', () => {
    registerLessonExceptionHeldBuilders()
    expect(heldMessageBuilders.lesson_cancelled).toBe(buildLessonCancelledRequest)
  })
})
