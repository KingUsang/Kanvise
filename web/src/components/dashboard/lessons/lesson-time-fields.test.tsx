import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LessonTimeFields } from './lesson-time-fields'

const noop = () => undefined

describe('LessonTimeFields', () => {
  it('says so when the clocks skip the start time', () => {
    render(<LessonTimeFields start="2037-03-29T01:30" end="2037-03-29T03:30" zone="Europe/London" onStart={noop} onEnd={noop} />)
    expect(screen.getByText('The clocks skip that start time, so the lesson starts at 2:30 AM.')).toBeInTheDocument()
  })

  it('shows the real length across a clock change', () => {
    render(<LessonTimeFields start="2037-03-29T00:00" end="2037-03-29T03:00" zone="Europe/London" onStart={noop} onEnd={noop} />)
    expect(screen.getByText(/2 hours/)).toBeInTheDocument()
    expect(screen.queryByText(/clocks skip/)).toBeNull()
  })
})
