import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ fetchBanks: vi.fn(), resolveBankAccount: vi.fn(), savePayoutAccount: vi.fn() }))

vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/toast', () => ({ toast: { success: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/payments-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/payments-api')>()),
  fetchBanks: mocks.fetchBanks,
  resolveBankAccount: mocks.resolveBankAccount,
  savePayoutAccount: mocks.savePayoutAccount,
}))

import { PayoutAccountDialog } from './payout-account-dialog'

function renderDialog(props: Partial<React.ComponentProps<typeof PayoutAccountDialog>> = {}) {
  const handlers = { onClose: vi.fn(), onSaved: vi.fn() }
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PayoutAccountDialog open {...handlers} {...props} /></QueryClientProvider>)
  return handlers
}

async function fill() {
  const bank = await screen.findByRole('combobox', { name: 'Bank' })
  await waitFor(() => expect(bank).not.toBeDisabled())
  fireEvent.focus(bank)
  fireEvent.click(await screen.findByRole('option', { name: 'GTBank' }))
  fireEvent.change(screen.getByLabelText('Account number'), { target: { value: '0123456789' } })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.fetchBanks.mockResolvedValue([{ id: 1, name: 'GTBank', code: '058' }, { id: 2, name: 'Access Bank', code: '044' }])
  mocks.resolveBankAccount.mockResolvedValue({ account_name: 'ADEBOWALE EZEKIEL' })
  mocks.savePayoutAccount.mockResolvedValue({ subaccount_code: 'ACCT_1', business_name: 'ADEBOWALE EZEKIEL', bank_code: '058', account_number: '0123456789' })
})
afterEach(cleanup)

describe('Payout account dialog', () => {
  it('keeps Save disabled until the account name is confirmed, then saves it', async () => {
    const { onSaved, onClose } = renderDialog()
    expect(screen.getByRole('button', { name: 'Save bank account' })).toBeDisabled()
    await fill()
    expect(await screen.findByText('ADEBOWALE EZEKIEL')).toBeInTheDocument()
    expect(screen.getByText('Is this your account?')).toBeInTheDocument()
    expect(mocks.resolveBankAccount).toHaveBeenCalledWith({ account_number: '0123456789', bank_code: '058', country: 'nigeria' }, expect.anything())
    fireEvent.click(screen.getByRole('button', { name: 'Save bank account' }))
    await waitFor(() => expect(mocks.savePayoutAccount).toHaveBeenCalledWith({ business_name: 'ADEBOWALE EZEKIEL', account_number: '0123456789', bank_code: '058', country: 'nigeria' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(onClose).toHaveBeenCalled()
  })

  it('loads South African banks and takes the holder name by hand, with no name check', async () => {
    mocks.fetchBanks.mockImplementation(async (country: string) => country === 'south_africa' ? [{ id: 9, name: 'Capitec Bank', code: '470010' }] : [{ id: 1, name: 'GTBank', code: '058' }])
    mocks.savePayoutAccount.mockResolvedValue({ subaccount_code: 'ACCT_ZA', business_name: 'THANDI DLAMINI', bank_code: '470010', account_number: '1234567890' })
    const { onSaved } = renderDialog()
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'south_africa' } })
    await waitFor(() => expect(mocks.fetchBanks).toHaveBeenCalledWith('south_africa'))
    const bank = await screen.findByRole('combobox', { name: 'Bank' })
    await waitFor(() => expect(bank).not.toBeDisabled())
    fireEvent.focus(bank)
    fireEvent.click(await screen.findByRole('option', { name: 'Capitec Bank' }))
    fireEvent.change(screen.getByLabelText('Account number'), { target: { value: '1234567890' } })
    expect(screen.getByRole('button', { name: 'Save bank account' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Account holder name'), { target: { value: 'THANDI DLAMINI' } })
    expect(mocks.resolveBankAccount).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Save bank account' }))
    await waitFor(() => expect(mocks.savePayoutAccount).toHaveBeenCalledWith({ business_name: 'THANDI DLAMINI', account_number: '1234567890', bank_code: '470010', country: 'south_africa' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
  })

  it('lists India as not available yet and does not let it be chosen', async () => {
    renderDialog()
    expect(await screen.findByRole('option', { name: 'India (not available yet)' })).toBeDisabled()
  })

  it('says so when the account is not found, and never enables Save', async () => {
    const { ApiRequestError } = await import('@/lib/api-request')
    mocks.resolveBankAccount.mockRejectedValue(new ApiRequestError(422, 'Could not resolve account'))
    renderDialog()
    await fill()
    expect(await screen.findByText("We couldn't find that account. Check the number and bank.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save bank account' })).toBeDisabled()
  })

  it('shows the save failure and keeps what was entered', async () => {
    mocks.savePayoutAccount.mockRejectedValue(new Error('Paystack refused the account'))
    const { onClose } = renderDialog()
    await fill()
    await screen.findByText('ADEBOWALE EZEKIEL')
    fireEvent.click(screen.getByRole('button', { name: 'Save bank account' }))
    expect(await screen.findByText('Paystack refused the account')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Account number')).toHaveValue('0123456789')
  })

  it('opens the bank list above the dialog, so a tap can reach it', async () => {
    renderDialog()
    const bank = await screen.findByRole('combobox', { name: 'Bank' })
    await waitFor(() => expect(bank).not.toBeDisabled())
    fireEvent.focus(bank)
    const list = await screen.findByRole('listbox', { name: 'Banks' })
    const zIndex = (element: Element | null) => Number(/(?:^|\s)z-\[(\d+)\]/.exec(element?.className ?? '')?.[1] ?? 0)
    const scrim = screen.getByRole('dialog').parentElement
    expect(zIndex(list)).toBeGreaterThan(zIndex(scrim))
    expect(list).toHaveAttribute('data-keep-interactive')
    expect(list.closest('[inert]')).toBeNull()
  })

  it('closes only the bank list on Escape, not the dialog', async () => {
    const { onClose } = renderDialog()
    const bank = await screen.findByRole('combobox', { name: 'Bank' })
    await waitFor(() => expect(bank).not.toBeDisabled())
    fireEvent.focus(bank)
    await screen.findByRole('listbox', { name: 'Banks' })
    fireEvent.keyDown(bank, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('listbox', { name: 'Banks' })).toBeNull())
    expect(onClose).not.toHaveBeenCalled()
  })

  it('names the current account when changing it', async () => {
    renderDialog({ existing: { subaccount_code: 'ACCT_1', business_name: 'ADA OBI', bank_code: '058', account_number: '0123456789' } })
    expect(await screen.findByText(/Payments already made are not affected/)).toBeInTheDocument()
    expect(screen.getByText('Change your bank account')).toBeInTheDocument()
  })
})
