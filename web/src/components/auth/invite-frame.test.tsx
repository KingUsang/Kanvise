import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { InviteFrame, InviteLoading } from './invite-frame'

afterEach(cleanup)

const invitation = { role: 'student' as const, email: 'sade@example.com', school_name: 'Kemi Learning Hub', status: 'pending' }

describe('InviteFrame (redesign Phase 3)', () => {
  it('uses the sign-in layout, with the invitation in the navy panel', () => {
    render(<InviteFrame invitation={invitation}><p>Form</p></InviteFrame>)
    expect(screen.getByText('You’re invited to')).toBeInTheDocument()
    expect(screen.getByText('Kemi Learning Hub')).toBeInTheDocument()
    expect(screen.getByText('sade@example.com')).toBeInTheDocument()
    expect(screen.queryByText('Run your tutoring without the busywork.')).not.toBeInTheDocument()
  })

  it('keeps the sign-in words in the panel when the invitation cannot be used', () => {
    render(<InviteFrame invitation={{ ...invitation, status: 'expired' }} unavailable><p>Gone</p></InviteFrame>)
    expect(screen.getByText('Run your tutoring without the busywork.')).toBeInTheDocument()
    expect(screen.queryByText('You’re invited to')).not.toBeInTheDocument()
  })

  it('says the same thing on every loading step', () => {
    render(<InviteLoading />)
    expect(screen.getByRole('status')).toHaveTextContent('Opening your invitation…')
  })
})
