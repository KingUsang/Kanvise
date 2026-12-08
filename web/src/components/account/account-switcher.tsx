'use client'

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { usePathname, useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ChevronDown, LoaderCircle, RefreshCw } from 'lucide-react'

import { useAnchoredPosition, type AnchorPlacement } from '@/components/ui/anchored-position'

import { getApiUrl } from '@/config/api'
import { authenticatedApiFetch } from '@/lib/authenticated-fetch'
import {
  clearActiveAccountId,
  getActiveAccountId,
  isValidAccountId,
  setActiveAccountId,
  subscribeToActiveAccount,
} from '@/lib/account-preference'
import { loginHref } from '@/lib/auth-continuation'
import { appForMembershipRole, appHome, isStudentAppPath } from '@/lib/account-cookie'
import { rememberAccountSwitch } from '@/lib/shell-preferences'
import { toast } from '@/lib/toast'
import { accountRoleWord } from './account-role-word'

export type AccountMembership = {
  id: string
  school_id: string
  role: 'admin' | 'tutor' | 'learner'
  joined_at: string
  school: { id: string; name: string } | null
  active?: boolean
}

export class AccountSwitcherError extends Error {
  constructor(readonly code: string, readonly userMessage: string) {
    super(userMessage)
    this.name = 'AccountSwitcherError'
  }
}

function safeApiMessage(code: unknown, fallback: string) {
  if (code === 'SESSION_EXPIRED') return 'Your session has ended. Please sign in again.'
  if (code === 'FORBIDDEN' || code === 'ACCOUNT_ACCESS_DENIED') return 'That tutoring account is no longer available.'
  if (code === 'CENTRES_UNAVAILABLE' || code === 'CENTRE_SELECTION_UNAVAILABLE') return 'We could not verify your tutoring accounts. Try again.'
  return fallback
}

export async function responseBody(response: Response, fallback: string) {
  const body = await response.json().catch(() => null) as { data?: unknown; code?: string } | null
  if (!response.ok) throw new AccountSwitcherError(body?.code || 'ACCOUNT_SWITCH_FAILED', safeApiMessage(body?.code, fallback))
  return body
}

function parseMemberships(body: { data?: unknown } | null) {
  if (!Array.isArray(body?.data)) throw new AccountSwitcherError('INVALID_ACCOUNT_RESPONSE', 'We could not read your tutoring accounts. Try again.')
  return body.data.flatMap((value): AccountMembership[] => {
    if (!value || typeof value !== 'object') return []
    const item = value as Partial<AccountMembership>
    if (typeof item.id !== 'string' || !isValidAccountId(item.school_id) || !['admin', 'tutor', 'learner'].includes(item.role || '') || typeof item.joined_at !== 'string') return []
    const school = item.school && typeof item.school === 'object' && isValidAccountId(item.school.id) && typeof item.school.name === 'string'
      ? { id: item.school.id, name: item.school.name }
      : null
    return [{ id: item.id, school_id: item.school_id, role: item.role as AccountMembership['role'], joined_at: item.joined_at, school, active: item.active === true }]
  })
}

export async function loadMemberships() {
  try {
    const response = await authenticatedApiFetch(`${getApiUrl()}/students/me/centres?limit=100`, { cache: 'no-store' })
    return parseMemberships(await responseBody(response, 'We could not load your tutoring accounts. Try again.'))
  } catch (error) {
    if (error instanceof AccountSwitcherError) throw error
    throw new AccountSwitcherError('ACCOUNT_LIST_UNAVAILABLE', 'We could not load your tutoring accounts. Check your connection and try again.')
  }
}

export function useAccountMemberships(enabled = true) {
  const [preferredAccountId, setPreferredAccountId] = useState(getActiveAccountId)
  useEffect(() => subscribeToActiveAccount(() => setPreferredAccountId(getActiveAccountId())), [])

  const query = useQuery({ queryKey: ['account-memberships'], queryFn: loadMemberships, staleTime: 5 * 60_000, retry: false, enabled })
  const selected = useMemo(() => {
    if (!query.data?.length) return null
    // A stored selection is kept only while it is still an active membership.
    // Otherwise the only membership is chosen automatically; with several the
    // person picks one (the API answers ACCOUNT_SELECTION_REQUIRED meanwhile).
    return query.data.find(account => account.school_id === preferredAccountId) || (query.data.length === 1 ? query.data[0] : null)
  }, [preferredAccountId, query.data])

  useEffect(() => {
    if (!query.isSuccess) return
    const nextAccountId = selected?.school_id || null
    if (nextAccountId === preferredAccountId) return
    if (nextAccountId) setActiveAccountId(nextAccountId, selected?.role)
    else clearActiveAccountId()
  }, [preferredAccountId, query.isSuccess, selected])

  return { ...query, selected }
}

/** Tells the API which account to use, then stores the choice on this device. */
export async function switchAccountOnServer(accountId: string, role?: string | null) {
  const response = await authenticatedApiFetch(`${getApiUrl()}/students/me/centres/${accountId}/select`, { method: 'POST' })
  await responseBody(response, 'We could not switch tutoring accounts. Try again.')
  setActiveAccountId(accountId, role)
}

const subscribeNothing = () => () => {}

/**
 * `onlyWithSeveral` hides the control for a person with a single account,
 * for places (the student top bar) where it should not take space unneeded.
 */
export function AccountSwitcher({
  compact = false,
  onlyWithSeveral = false,
  placement = 'bottom-start',
}: {
  compact?: boolean
  onlyWithSeveral?: boolean
  placement?: AnchorPlacement
}) {
  const router = useRouter()
  const pathname = usePathname()
  const queryClient = useQueryClient()
  const listboxId = useId()
  const [open, setOpen] = useState(false)
  const [switchingTo, setSwitchingTo] = useState<string | null>(null)
  const [switchError, setSwitchError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const canPortal = useSyncExternalStore(subscribeNothing, () => true, () => false)
  const position = useAnchoredPosition(open, buttonRef, panelRef, placement)
  const memberships = useAccountMemberships()

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (!rootRef.current?.contains(target) && !panelRef.current?.contains(target)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        buttonRef.current?.focus()
        return
      }
      if (event.key === 'Tab') {
        setOpen(false)
        return
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
        const options = Array.from(panelRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)') ?? [])
        if (options.length === 0) return
        event.preventDefault()
        const currentIndex = options.findIndex((el) => el === document.activeElement)
        let nextIndex = 0
        if (event.key === 'Home') nextIndex = 0
        else if (event.key === 'End') nextIndex = options.length - 1
        else if (event.key === 'ArrowDown') nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % options.length
        else if (event.key === 'ArrowUp') nextIndex = currentIndex <= 0 ? options.length - 1 : currentIndex - 1
        options[nextIndex]?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const selectAccount = async (accountId: string) => {
    if (accountId === memberships.selected?.school_id || switchingTo) {
      setOpen(false)
      return
    }
    setSwitchError(null)
    setSwitchingTo(accountId)
    try {
      const target = memberships.data?.find(account => account.school_id === accountId)
      await switchAccountOnServer(accountId, target?.role)
      await queryClient.cancelQueries()
      queryClient.clear()
      setOpen(false)
      // The other app (student or staff) is a different page tree: load its home in full.
      const targetIsStudent = Boolean(target && appForMembershipRole(target.role) === 'student')
      const onStudentApp = isStudentAppPath(pathname || '')
      if (target && targetIsStudent !== onStudentApp) {
        rememberAccountSwitch(target.school?.name || 'your tutoring account')
        window.location.assign(appHome(appForMembershipRole(target.role)))
      } else if (target && targetIsStudent && onStudentApp) {
        toast.success(`Switched to ${target.school?.name || 'your tutoring account'}.`)
        if (pathname && pathname !== '/dashboard/student') {
          router.replace('/dashboard/student')
        }
      }
    } catch (error) {
      if (error instanceof AccountSwitcherError && error.code === 'SESSION_EXPIRED') {
        router.replace(loginHref({ redirect: `${pathname}${window.location.search}` }))
        return
      }
      setSwitchError(error instanceof AccountSwitcherError ? error.userMessage : 'We could not switch tutoring accounts. Try again.')
    } finally {
      setSwitchingTo(null)
    }
  }

  const currentName = memberships.selected?.school?.name || 'Choose tutoring account'
  const isLoading = memberships.isPending || Boolean(switchingTo)

  if (onlyWithSeveral && !(memberships.data && memberships.data.length > 1)) return null

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label="Choose tutoring account"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => setOpen(value => !value)}
        onKeyDown={(event) => {
          if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault()
            setOpen(true)
          }
        }}
        className={`flex min-h-11 max-w-64 items-center gap-2 rounded-xl border border-[#ded9d4] bg-white px-3 text-left text-sm text-[#2e2877] hover:bg-[#f8f6f3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2e2877] ${compact ? 'max-w-48' : ''}`}
      >
        {isLoading ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : null}
        <span className="min-w-0 flex-1 truncate font-medium">{currentName}</span><ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && canPortal ? createPortal(
        <div
          ref={panelRef}
          id={listboxId}
          data-keep-interactive=""
          style={{ top: position?.top ?? 0, left: position?.left ?? 0, maxHeight: position?.maxHeight }}
          className="fixed z-[100001] flex w-72 max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-2xl border border-[#e3ded9] bg-white shadow-xl"
          role="listbox"
          aria-label="Tutoring accounts"
        >
          <div className="shrink-0 border-b border-[#eeeae6] px-4 py-3"><p className="text-xs font-medium uppercase tracking-wide text-[#77727e]">Tutoring account</p><p className="mt-1 text-sm text-[#4f4a54]">Choose where this workspace should operate.</p></div>
          {memberships.isPending ? <p className="px-4 py-4 text-sm text-[#716c76]">Loading accounts…</p> : null}
          {memberships.isError ? <div className="space-y-3 px-4 py-4" role="alert"><p className="text-sm text-[#7c2d12]">{memberships.error instanceof AccountSwitcherError ? memberships.error.userMessage : 'We could not load your tutoring accounts.'}</p><button type="button" onClick={() => void memberships.refetch()} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#2e2877] px-3 text-sm font-medium text-white"><RefreshCw size={15} />Try again</button></div> : null}
          {memberships.isSuccess && memberships.data.length === 0 ? <p className="px-4 py-4 text-sm text-[#716c76]">No active tutoring accounts are available yet.</p> : null}
          {memberships.isSuccess && memberships.data.length > 0 ? <div className="min-h-0 max-h-72 flex-1 overflow-y-auto p-2">{memberships.data.map(account => {
            const isSelected = account.school_id === memberships.selected?.school_id
            return <button key={account.id} type="button" role="option" aria-selected={isSelected} disabled={isLoading} onClick={() => void selectAccount(account.school_id)} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-[#f5f2ef] focus-visible:outline-2 focus-visible:outline-[#2e2877] disabled:opacity-60"><span className="min-w-0 flex-1"><span className="block truncate font-medium text-[#2e2877]">{account.school?.name || 'Tutoring account'}</span><span className="mt-0.5 block text-xs text-[#77727e]">{accountRoleWord(account.role)}</span></span>{isSelected ? <Check size={17} className="shrink-0 text-[#2e2877]" aria-label="Selected" /> : null}</button>
          })}</div> : null}
          {switchError ? <p className="shrink-0 border-t border-[#eeeae6] px-4 py-3 text-sm text-[#7c2d12]" role="alert">{switchError}</p> : null}
        </div>,
        document.body,
      ) : null}
    </div>
  )
}
