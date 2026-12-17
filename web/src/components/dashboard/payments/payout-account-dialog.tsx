'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, ChevronDown, Loader2, Search } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { useAnchoredPosition } from '@/components/ui/anchored-position'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/dialog'
import { Field, fieldControlClassName } from '@/components/ui/field'
import { useActiveAccountId } from '@/lib/account-preference'
import { ApiRequestError } from '@/lib/api-request'
import { fetchBanks, PAYOUT_COUNTRIES, paymentQueryKeys, resolveBankAccount, savePayoutAccount, type Bank, type PayoutAccount, type PayoutCountry } from '@/lib/payments-api'
import { toast } from '@/lib/toast'

/*
 * One dialog for the payout bank account, opened in place from every screen
 * that needs it (wizards, Payments page, setup, lesson and course pages). It
 * stacks over a wizard without losing the wizard's state. The tutor picks a
 * country first and the bank list follows it. For Nigeria, Paystack checks the
 * account name before anything is saved; for South Africa it cannot, so the
 * tutor types the account holder's name.
 */

type Resolved = { state: 'idle' } | { state: 'checking' } | { state: 'found'; name: string } | { state: 'error'; message: string }

export function PayoutAccountDialog({ open, onClose, onSaved, existing }: {
  open: boolean
  onClose: () => void
  /** Called after the account is saved, so the screen that opened the dialog can carry on. */
  onSaved?: (account: PayoutAccount) => void
  /** The account being changed. Prefills nothing secret: the bank and the last 4 digits only. */
  existing?: PayoutAccount | null
}) {
  const accountId = useActiveAccountId()
  const queryClient = useQueryClient()
  const [countryId, setCountryId] = useState<PayoutCountry>('nigeria')
  const country = PAYOUT_COUNTRIES.find((item) => item.id === countryId) ?? PAYOUT_COUNTRIES[0]
  const banks = useQuery({ queryKey: paymentQueryKeys.banks(countryId), queryFn: () => fetchBanks(countryId), enabled: open, staleTime: 60 * 60_000 })
  const listId = useId()
  const [holder, setHolder] = useState('')

  const [query, setQuery] = useState('')
  const [bank, setBank] = useState<Bank | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [number, setNumber] = useState('')
  const [resolved, setResolved] = useState<Resolved>({ state: 'idle' })
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const request = useRef(0)
  const comboAnchorRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const listOpen = open && menuOpen && !banks.isPending
  const listPosition = useAnchoredPosition(listOpen, comboAnchorRef, listRef, 'bottom-start')

  const shown = useMemo(() => {
    const term = query.trim().toLocaleLowerCase()
    const all = banks.data ?? []
    return term && bank?.name !== query ? all.filter((item) => item.name.toLocaleLowerCase().includes(term)) : all
  }, [banks.data, query, bank])

  // Resolving the name happens on its own once there are 10 digits and a bank. A newer
  // attempt cancels the older one, so a slow answer for an old number is never shown.
  useEffect(() => {
    if (!country.checksName || number.length !== country.minDigits || !bank) { request.current += 1; setResolved({ state: 'idle' }); return }
    const mine = ++request.current
    const controller = new AbortController()
    setResolved({ state: 'checking' })
    resolveBankAccount({ account_number: number, bank_code: bank.code, country: countryId }, controller.signal)
      .then((result) => { if (mine === request.current) setResolved({ state: 'found', name: result.account_name }) })
      .catch((error) => {
        if (mine !== request.current || controller.signal.aborted) return
        const message = error instanceof ApiRequestError && error.status > 0 && error.status < 500
          ? 'We couldn\'t find that account. Check the number and bank.'
          : 'Paystack is not responding. Try again in a minute.'
        setResolved({ state: 'error', message })
      })
    return () => controller.abort()
  }, [number, bank, country, countryId])

  if (!open) return null

  const changeCountry = (next: PayoutCountry) => {
    setCountryId(next); setBank(null); setQuery(''); setNumber(''); setHolder(''); setResolved({ state: 'idle' }); setFailure(null); setMenuOpen(false)
  }
  const pick = (item: Bank) => { setBank(item); setQuery(item.name); setMenuOpen(false); setFailure(null) }
  const changing = Boolean(existing)

  async function save() {
    const name = country.checksName ? (resolved.state === 'found' ? resolved.name : '') : holder.trim()
    if (!name || !bank) return
    setSaving(true)
    setFailure(null)
    try {
      const saved = await savePayoutAccount({ business_name: name, account_number: number, bank_code: bank.code, country: countryId })
      await queryClient.invalidateQueries({ queryKey: paymentQueryKeys.payout(accountId) })
      toast.success(changing ? 'Bank account changed.' : 'Bank account saved. You can now create paid lessons.')
      onSaved?.(saved)
      onClose()
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "We couldn't save your bank account. Try again.")
    } finally {
      setSaving(false)
    }
  }

  const numberOk = number.length >= country.minDigits && number.length <= country.maxDigits
  const nameOk = country.checksName ? resolved.state === 'found' : holder.trim().length >= 2
  const canSave = nameOk && numberOk && Boolean(bank) && !saving
  const digitsText = country.minDigits === country.maxDigits ? `${country.minDigits}-digit` : `${country.minDigits} to ${country.maxDigits}-digit`
  const reason = !bank ? 'Choose your bank.' : !numberOk ? `Enter your ${digitsText} account number.` : !country.checksName && !nameOk ? "Enter the account holder's name." : resolved.state === 'checking' ? 'Checking the account name…' : resolved.state === 'error' ? resolved.message : ''

  return (
    <ModalDialog
      open
      onClose={onClose}
      busy={saving}
      size="sm"
      title={changing ? 'Change your bank account' : 'Add your bank account'}
      subtitle="Payments from your students go here."
      footer={(
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={() => void save()} disabled={!canSave} aria-describedby={!canSave && reason ? 'payout-reason' : undefined}>
            {saving ? <><Loader2 aria-hidden="true" className="size-4 animate-spin" />Saving…</> : 'Save bank account'}
          </Button>
        </div>
      )}
    >
      <div className="space-y-5">
        {failure ? <Alert role="alert">{failure}</Alert> : null}
        {banks.isError ? (
          <Alert role="alert">
            We couldn&apos;t load the list of banks. <button type="button" onClick={() => void banks.refetch()} className="font-medium underline underline-offset-2">Try again</button>
          </Alert>
        ) : null}
        {changing && existing ? (
          <p className="rounded-dashboard-control bg-dashboard-surface-subtle px-3 py-2 text-dashboard-small text-dashboard-muted">
            New payments go to the new account. Payments already made are not affected. Now: {existing.business_name}, ••••{existing.account_number.slice(-4)}.
          </p>
        ) : null}

        <Field label="Country">
          <select
            className={fieldControlClassName}
            value={countryId}
            disabled={saving}
            onChange={(event) => changeCountry(event.target.value as PayoutCountry)}
          >
            {PAYOUT_COUNTRIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            <option disabled>India (not available yet)</option>
          </select>
        </Field>

        <div className="space-y-1.5">
          <label htmlFor={`${listId}-input`} className="block text-sm font-normal text-dashboard-foreground">Bank</label>
          <div ref={comboAnchorRef} className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dashboard-muted" />
            <input
              id={`${listId}-input`}
              role="combobox"
              aria-expanded={menuOpen}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={menuOpen && shown[active] ? `${listId}-${shown[active].id}` : undefined}
              className={`${fieldControlClassName} pl-9 pr-9`}
              autoComplete="off"
              placeholder={banks.isPending ? 'Loading banks…' : 'Search for your bank'}
              disabled={banks.isPending || saving}
              value={query}
              data-autofocus=""
              onFocus={() => setMenuOpen(true)}
              onBlur={() => setMenuOpen(false)}
              onChange={(event) => { setQuery(event.target.value); setBank(null); setMenuOpen(true); setActive(0) }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') { event.preventDefault(); setMenuOpen(true); setActive((index) => Math.min(index + 1, shown.length - 1)) }
                else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((index) => Math.max(index - 1, 0)) }
                else if (event.key === 'Enter' && menuOpen && shown[active]) { event.preventDefault(); pick(shown[active]) }
                else if (event.key === 'Escape' && menuOpen) { event.stopPropagation(); setMenuOpen(false) }
              }}
            />
            <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-dashboard-muted" />
            {listOpen && typeof document !== 'undefined' ? createPortal(
              <ul
                ref={listRef}
                id={listId}
                role="listbox"
                aria-label="Banks"
                // The dialog's scrim sits at z-[99999] and marks other <body> children inert.
                // Like Menu, the list must sit above it and stay interactive, or a tap can't reach it.
                data-keep-interactive=""
                style={{
                  position: 'fixed',
                  top: listPosition?.top ?? 0,
                  left: listPosition?.left ?? 0,
                  width: comboAnchorRef.current?.offsetWidth || undefined,
                  maxHeight: listPosition ? Math.min(224, Math.max(120, listPosition.maxHeight)) : 224,
                  visibility: listPosition ? 'visible' : 'hidden',
                }}
                className="z-[100001] overflow-y-auto rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface py-1 shadow-lg"
              >
                {shown.length > 0 ? shown.map((item, index) => (
                  <li
                    key={item.id}
                    id={`${listId}-${item.id}`}
                    role="option"
                    aria-selected={item.code === bank?.code}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pick(item)}
                    onMouseEnter={() => setActive(index)}
                    className={`flex min-h-11 cursor-pointer items-center px-3 ${index === active ? 'bg-dashboard-surface-subtle' : ''} text-dashboard-foreground`}
                  >
                    {item.name}
                  </li>
                )) : <li className="px-3 py-3 text-dashboard-muted">No bank matches that search.</li>}
              </ul>,
              document.body,
            ) : null}
          </div>
        </div>

        <Field label="Account number">
          <input
            className={fieldControlClassName}
            inputMode="numeric"
            autoComplete="off"
            maxLength={country.maxDigits}
            placeholder={country.example}
            disabled={saving}
            value={number}
            onChange={(event) => { setNumber(event.target.value.replace(/\D/g, '')); setFailure(null) }}
          />
        </Field>

        {!country.checksName ? (
          <Field label="Account holder name" hint="Exactly as your bank shows it.">
            <input className={fieldControlClassName} autoComplete="off" disabled={saving} value={holder} onChange={(event) => { setHolder(event.target.value); setFailure(null) }} />
          </Field>
        ) : null}

        <div aria-live="polite" className="min-h-6">
          {resolved.state === 'checking' ? (
            <p className="flex items-center gap-2 text-dashboard-small text-dashboard-muted"><Loader2 aria-hidden="true" className="size-4 animate-spin" />Checking the account name…</p>
          ) : resolved.state === 'found' ? (
            <div className="flex items-start gap-2 rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface-subtle px-3 py-2">
              <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-dashboard-success" />
              <p className="min-w-0 text-dashboard-foreground"><span className="block font-medium uppercase">{resolved.name}</span><span className="block text-dashboard-small text-dashboard-muted">Is this your account?</span></p>
            </div>
          ) : resolved.state === 'error' ? (
            <p role="alert" className="text-dashboard-small text-dashboard-danger">{resolved.message}</p>
          ) : null}
        </div>

        {!canSave && reason && resolved.state !== 'error' ? <p id="payout-reason" className="text-dashboard-small text-dashboard-muted">{reason}</p> : null}
        <p className="text-dashboard-small text-dashboard-muted">
          {country.checksName
            ? 'We check the name with Paystack so your money goes to the right place.'
            : 'We can\'t check the name automatically for this country, so make sure the details match your bank exactly.'}
          {' '}Nigeria and South Africa only for now. Other countries are coming.
        </p>
      </div>
    </ModalDialog>
  )
}
