import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { StudentHomeView } from './student-home-view'

const today = new Date('2026-12-01T10:00:00Z')

describe('StudentHomeView (SA-03, Empty first day)', () => {
  it('greets the student and shows the three empty cards with the spec wording', () => {
    render(<StudentHomeView firstName="Casey" tutor="Michael" today={today} timeZone="Africa/Lagos" />)
    expect(screen.getByRole('heading', { name: 'Hi Casey' })).toBeInTheDocument()
    expect(screen.getByText('Tuesday 1 December')).toBeInTheDocument()
    expect(screen.getByText('No lesson booked yet.')).toBeInTheDocument()
    expect(screen.getByText('Michael will add your next one.')).toBeInTheDocument()
    expect(screen.getByText('Nothing due right now.')).toBeInTheDocument()
    expect(screen.getByText("When Michael books your first lesson, you'll see it here. You'll also find homework and what Michael says after each lesson.")).toBeInTheDocument()
  })

  it('has no lesson or homework rows and no links to them', () => {
    render(<StudentHomeView firstName="Casey" tutor="Michael" today={today} />)
    expect(screen.queryAllByRole('link')).toHaveLength(0)
    expect(screen.queryByText(/Add to calendar|Join|Let Michael know|Read the full summary/)).not.toBeInTheDocument()
  })

  it('shows the one-time reminder card and answers it', () => {
    const onTurnOn = vi.fn()
    const onNotNow = vi.fn()
    render(<StudentHomeView firstName="Casey" tutor="Michael" today={today} reminder={{ onTurnOn, onNotNow }} />)
    expect(screen.getByText('Get a reminder before each lesson.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Turn on notifications' }))
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(onTurnOn).toHaveBeenCalledOnce()
    expect(onNotNow).toHaveBeenCalledOnce()
  })

  it('leaves the reminder card out once it has been answered, and shows a failed turn-on', () => {
    const { rerender } = render(<StudentHomeView firstName="Casey" tutor="Michael" today={today} reminder={null} />)
    expect(screen.queryByText('Get a reminder before each lesson.')).not.toBeInTheDocument()
    rerender(<StudentHomeView firstName="Casey" tutor="Michael" today={today} reminder={{ onTurnOn: vi.fn(), onNotNow: vi.fn(), error: 'Notifications are blocked in your browser settings.' }} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Notifications are blocked in your browser settings.')
  })
})
