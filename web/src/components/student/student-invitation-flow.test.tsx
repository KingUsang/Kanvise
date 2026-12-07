import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { StudentSetPassword, StudentWelcome } from './student-invitation-flow'

beforeEach(() => {
  window.matchMedia = ((query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), onchange: null, dispatchEvent: vi.fn() })) as unknown as typeof window.matchMedia
})

const props = { email: 'casey@example.com', fullName: 'Casey Davis', onFullName: vi.fn(), password: '', onPassword: vi.fn(), saving: false, valid: false, onSubmit: vi.fn() }

describe('StudentSetPassword (SA-01)', () => {
  it('shows the name and email from the invitation and asks only for a password', () => {
    render(<StudentSetPassword {...props} />)
    expect(screen.getByRole('heading', { name: 'Set your password' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Casey Davis')
    expect(screen.getByLabelText('Email')).toHaveValue('casey@example.com')
    expect(screen.getByLabelText('Email')).toHaveAttribute('readonly')
    expect(screen.queryByLabelText(/confirm/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Create account/ })).toBeDisabled()
  })

  it('has a show and hide eye on the password', () => {
    render(<StudentSetPassword {...props} password="Secret123" />)
    const field = screen.getByLabelText('Password') as HTMLInputElement
    expect(field.type).toBe('password')
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
    expect(field.type).toBe('text')
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(field.type).toBe('password')
  })

  it('says nothing about whether the student already uses Kanvise and offers no other sign-in', () => {
    const { container } = render(<StudentSetPassword {...props} />)
    expect(container.textContent).not.toMatch(/already use|already have|existing/i)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('creates the account from the form and shows an error line', () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault())
    render(<StudentSetPassword {...props} valid password="Secret123" error="We couldn't finish accepting this invitation right now. Try again." onSubmit={onSubmit} />)
    expect(screen.getByRole('alert')).toHaveTextContent("We couldn't finish accepting this invitation right now.")
    fireEvent.click(screen.getByRole('button', { name: /Create account/ }))
    expect(onSubmit).toHaveBeenCalledOnce()
  })

  it('explains why Create account is disabled when name is a single word or password is incomplete', () => {
    render(<StudentSetPassword {...props} fullName="Casey" password="weak" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Enter both your first and last name.')
    expect(screen.getByText('At least 8 characters')).toBeInTheDocument()
    expect(screen.getByText('One uppercase letter')).toBeInTheDocument()
    expect(screen.getByText('One number')).toBeInTheDocument()
  })
})

describe('StudentWelcome (SA-01)', () => {
  it('says the fixed Kavi line and goes on with Let\'s go', async () => {
    const onContinue = vi.fn()
    render(<StudentWelcome firstName="Casey" tutor="Michael" onContinue={onContinue} />)
    expect(screen.getByText("Hi Casey, I'm Kavi. This is where your lessons with Michael live.")).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: "Let's go" }))
    expect(onContinue).toHaveBeenCalledOnce()
  })
})
