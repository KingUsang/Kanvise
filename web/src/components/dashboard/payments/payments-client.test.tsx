import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  overview: vi.fn(), totals: vi.fn(), orders: vi.fn(), links: vi.fn(), legacy: vi.fn(),
}))

vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'acc-1' }))
vi.mock('@/lib/payments-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/payments-api')>()),
  fetchPaymentsOverview: mocks.overview,
  fetchPaymentTotals: mocks.totals,
  fetchPaymentOrders: mocks.orders,
  fetchPaymentLinks: mocks.links,
  fetchLegacyPayments: mocks.legacy,
}))
vi.mock('./payout-account-dialog', () => ({ PayoutAccountDialog: () => null }))

import PaymentsClient from './payments-client'

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><PaymentsClient /></QueryClientProvider>)
}

const account = { subaccount_code: 'ACCT_1', business_name: 'Chen Maths', bank_code: '058', account_number: '0123456789' }

describe('Payments page', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.legacy.mockResolvedValue([])
    mocks.links.mockResolvedValue([])
  })

  it('invites a tutor with no bank account to add one first', async () => {
    mocks.overview.mockResolvedValue({ subaccount: null, subscription: null })
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Get paid through Kanvise' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Add bank account/ })).toBeInTheDocument()
    expect(mocks.orders).not.toHaveBeenCalled()
  })

  it('shows the payout strip, the totals and each payment with both amounts', async () => {
    mocks.overview.mockResolvedValue({ subaccount: account, subscription: null })
    mocks.totals.mockResolvedValue({ period: 'this_month', collected: { kobo: 4312000, display: '₦43,120.00', count: 1, also: '£20.00' }, open_links: 2, needs_time: 1, failed_recent: 0 })
    mocks.orders.mockResolvedValue({
      data: [{
        id: 'o1', created_at: '2026-12-01T10:00:00Z', paid_at: '2026-12-01T10:05:00Z', status: 'successful', payer_name: 'Ada Obi', payer_email: 'ada@example.com', student_name: null,
        price: { minor: 2000, currency: 'GBP', display: '£20.00' }, naira: { kobo: 4312000, display: '₦43,120.00', rate: 2156 }, reference: 'KPL-1', booking_status: 'awaiting', lesson_id: null,
        offer: { id: 'f1', title: 'Algebra catch-up', target: 'lesson', course_id: null },
      }],
      meta: { page: 1, page_size: 25, total: 1 },
    })
    renderPage()
    expect(await screen.findByText(/Payments go to ••••6789/)).toBeInTheDocument()
    expect(await screen.findByText('≈ £20.00')).toBeInTheDocument()
    expect((await screen.findAllByText('Ada Obi')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Needs a time').length).toBeGreaterThan(0)
    expect(screen.getAllByText('₦43,120.00 received').length).toBeGreaterThan(0)
  })

  it('shows a retryable error when the page cannot load', async () => {
    mocks.overview.mockRejectedValue(new Error('boom'))
    renderPage()
    expect(await screen.findByText("We couldn't load your payments.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Try again/ })).toBeInTheDocument()
  })
})
