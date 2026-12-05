import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }))

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } }),
}))
vi.mock('@/lib/account-preference', () => ({ accountContextHeaders: () => ({}) }))
vi.mock('@/lib/authenticated-fetch', () => ({ accountScopedFetch: mocks.fetch }))
vi.mock('@/components/dashboard/payments/edit-payout-modal', () => ({ default: () => null }))

import PaymentsPage from './page'

const ok = (data: unknown) => ({ ok: true, json: async () => ({ data }) })

describe('Payments page', () => {
  beforeEach(() => mocks.fetch.mockReset())

  it('shows the payout account, the plan and payments received in the shared look', async () => {
    mocks.fetch
      .mockResolvedValueOnce(ok({ subaccount: { business_name: 'Chen Maths', account_number: '0123456789' }, subscription: { amount: 15000, status: 'active', expires_at: '2027-01-01' } }))
      .mockResolvedValueOnce(ok([{ id: 'p1', status: 'successful', amount: 20000, centre_amount: 19000, paid_at: '2026-11-20', courses: { name: 'Algebra 1' }, user_profiles: { first_name: 'Casey', last_name: 'Davis' } }]))
    render(<PaymentsPage />)
    expect(await screen.findByRole('heading', { name: 'Bank account for payouts' })).toBeInTheDocument()
    expect(screen.getByText('Set up')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Change bank details/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Kanvise plan' })).toBeInTheDocument()
    expect(screen.getAllByText('Casey Davis').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Paid').length).toBeGreaterThan(0)
  })

  it('shows a skeleton while loading and a retryable error when loading fails', async () => {
    mocks.fetch.mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'boom' })
    render(<PaymentsPage />)
    expect(screen.getByRole('status', { name: 'Loading payments' })).toBeInTheDocument()
    expect(await screen.findByText("We couldn't load your payments.")).toBeInTheDocument()
    mocks.fetch
      .mockResolvedValueOnce(ok({ subaccount: null, subscription: null }))
      .mockResolvedValueOnce(ok([]))
    await userEvent.click(screen.getByRole('button', { name: /Try again/ }))
    expect(await screen.findByText('No student payments yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Add bank details/ })).toBeInTheDocument()
  })
})
