'use client'

import { Bell, BellOff, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { disableBrowserPush, enableBrowserPush, getBrowserPushState, type BrowserPushState } from '@/lib/push-notifications'
import { createClient } from '@/lib/supabase/client'
import { getCurrentAccessToken } from '@/lib/auth-session'
import { useActiveAccountId } from '@/lib/account-preference'

const descriptions: Record<BrowserPushState, string> = {
  loading: 'Checking this device…',
  unsupported: 'This browser does not support Web Push. On iPhone and iPad, install Kanvise to the Home Screen first.',
  blocked: 'Notifications are blocked. Allow them in your browser or device settings, then return here.',
  disabled: 'Get class reminders, deadlines, new quizzes, cancellations, and grading updates on this device.',
  enabled: 'This device will receive Kanvise updates even when the app is closed.',
  unavailable: 'Browser notifications are temporarily unavailable.',
}

export function BrowserPushSettings({ token: initialToken, previewState, previewError }: {
  token?: string
  /** Design-preview only: keeps the fixture offline and auth-free. */
  previewState?: BrowserPushState
  previewError?: 'load' | 'save' | null
}) {
  const accountId = useActiveAccountId()
  const [token, setToken] = useState(initialToken || '')
  const [state, setState] = useState<BrowserPushState>(previewState ?? 'loading')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<'load' | 'save' | null>(previewError ?? null)

  async function refresh() {
    if (previewState) {
      setState(previewState)
      setError(previewError ?? null)
      return
    }
    setState('loading')
    setError(null)
    const nextToken = initialToken || await getCurrentAccessToken(createClient())
    if (!nextToken) {
      setState('unavailable')
      setError('load')
      return
    }
    setToken(nextToken)
    try {
      setState(await getBrowserPushState(nextToken))
    } catch {
      setState('unavailable')
      setError('load')
    }
  }

  useEffect(() => {
    if (previewState) return
    let active = true
    setState('loading')
    setError(null)
    void refresh().catch(() => { if (active) { setState('unavailable'); setError('load') } })
    return () => { active = false }
  // Re-read the subscription/config when the selected tutoring account changes;
  // push subscriptions are account-scoped even though the browser device is shared.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialToken, accountId, previewState])

  async function toggle() {
    if (previewState) {
      if (previewError === 'save') {
        setError('save')
        return
      }
      setState((current) => current === 'enabled' ? 'disabled' : 'enabled')
      setError(null)
      return
    }
    setWorking(true)
    setError(null)
    try {
      if (state === 'enabled') {
        await disableBrowserPush(token)
        setState('disabled')
        toast.success('Browser notifications disabled on this device.')
      } else {
        await enableBrowserPush(token)
        setState('enabled')
        toast.success('Browser notifications enabled on this device.')
      }
    } catch {
      toast.error('Couldn\'t change browser notifications. Try again.')
      setError('save')
      setState(await getBrowserPushState(token).catch((): BrowserPushState => 'unavailable'))
    } finally { setWorking(false) }
  }

  const actionable = state === 'enabled' || state === 'disabled'
  return <section className="mt-6 rounded-2xl border border-[#e3ded9] bg-white p-5 sm:p-7">
    <div className="flex items-start gap-3"><span className="rounded-xl bg-[#f0edff] p-2.5 text-[#2e2877]">{state === 'enabled' ? <Bell size={20} /> : <BellOff size={20} />}</span><div><h2 className="font-semibold">Browser notifications</h2><p role="status" aria-live="polite" className="mt-1 text-sm leading-6 text-[#716c76]">{descriptions[state]}</p>{error ? <p role="alert" className="mt-2 text-sm text-[#87351f]">{error === 'load' ? "Couldn't load browser notifications. Try again." : "Couldn't change browser notifications. Try again."}</p> : null}</div></div>
    {actionable && <button disabled={working} onClick={() => void toggle()} className={`mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50 ${state === 'enabled' ? 'border border-[#d9d3cf] text-[#2e2877]' : 'bg-[#2e2877] text-white'}`}>{working ? <Loader2 className="animate-spin" size={17} /> : state === 'enabled' ? <BellOff size={17} /> : <Bell size={17} />}{state === 'enabled' ? 'Disable on this device' : 'Enable browser notifications'}</button>}
    {state === 'unavailable' && error === 'load' ? <button type="button" disabled={working} onClick={() => void refresh()} className="mt-5 inline-flex min-h-11 items-center rounded-xl border border-[#d9d3cf] px-4 text-sm font-semibold text-[#2e2877] disabled:opacity-50">Try again</button> : null}
  </section>
}
